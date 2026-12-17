-- Jeu de pronostics gratuit (Séniors A pour commencer) : à exécuter après schema.sql.
-- SQL Editor → coller ce fichier → Run. Ré-exécutable sans risque.
--
-- Règles du jeu : on pronostique le score exact avant le coup d'envoi.
--   3 pts = score exact, 1 pt = bon résultat (victoire / nul / défaite), 0 sinon.
-- Jeu gratuit, sans mise ni lot.
--
-- Sécurité (appliquée par la base, pas par le navigateur) :
--   * les matchs sont recopiés de Score'n'co toutes les 20 minutes par pg_cron (fonction pronos_sync) ;
--     personne ne peut les modifier depuis le site ;
--   * un pronostic ne peut être créé ou modifié qu'avant le coup d'envoi, et seulement par son auteur ;
--   * les pronostics des autres ne sont visibles qu'une fois le match commencé ;
--   * le classement public n'expose que les pseudos.

create extension if not exists http with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Équipes ouvertes aux pronostics (team_id Score'n'co et club qui publie leurs matchs)
create table if not exists public.pronos_equipes (
  team_id bigint primary key,
  club_id bigint not null,
  nom     text not null
);
insert into public.pronos_equipes (team_id, club_id, nom) values (20721, 111863, 'Séniors A')
on conflict (team_id) do update set club_id = excluded.club_id, nom = excluded.nom;

-- Matchs, recopiés de Score'n'co (id = identifiant du match chez Score'n'co)
create table if not exists public.pronos_matchs (
  id          bigint primary key,
  team_id     bigint not null references public.pronos_equipes on delete cascade,
  coup_envoi  timestamptz not null,
  competition text not null default '',
  statut      text not null,
  dom_nom     text not null,
  dom_logo    text,
  ext_nom     text not null,
  ext_logo    text,
  sms_dom     boolean not null,
  score_dom   smallint,
  score_ext   smallint,
  url         text,
  maj         timestamptz not null default now()
);
create index if not exists pronos_matchs_coup_envoi on public.pronos_matchs (coup_envoi);

-- Joueurs : un pseudo public par compte
create table if not exists public.pronos_joueurs (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  pseudo     text not null check (pseudo = btrim(pseudo) and char_length(pseudo) between 2 and 20 and pseudo !~ '[<>&"]'),
  created_at timestamptz not null default now()
);
create unique index if not exists pronos_joueurs_pseudo on public.pronos_joueurs (lower(pseudo));

-- Pronostics : score domicile - extérieur, dans l'ordre d'affichage du match
create table if not exists public.pronostics (
  user_id  uuid not null default auth.uid() references public.pronos_joueurs on delete cascade,
  match_id bigint not null references public.pronos_matchs on delete cascade,
  buts_dom smallint not null check (buts_dom between 0 and 30),
  buts_ext smallint not null check (buts_ext between 0 and 30),
  maj      timestamptz not null default now(),
  primary key (user_id, match_id)
);

-- Points d'un pronostic : 3 score exact, 1 bon résultat, 0 sinon (null si le match n'est pas fini)
create or replace function public.pronos_points(p_dom int, p_ext int, s_dom int, s_ext int) returns int
  language sql immutable
  as $$ select case
    when s_dom is null or s_ext is null then null
    when p_dom = s_dom and p_ext = s_ext then 3
    when sign(p_dom - p_ext) = sign(s_dom - s_ext) then 1
    else 0 end $$;

-- Un match est-il encore ouvert aux pronostics ?
create or replace function public.pronos_ouvert(m bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.pronos_matchs
                       where id = m and coup_envoi > now() and statut in ('to_come', 'postponed')) $$;

-- Classement public : pseudos et points uniquement ; « moi » signale la ligne du joueur connecté
create or replace function public.pronos_classement()
  returns table (rang bigint, pseudo text, points bigint, exacts bigint, bons bigint, joues bigint, moi boolean)
  language sql stable security definer set search_path = public
  as $$
    with pts as (
      select j.user_id, j.pseudo,
             public.pronos_points(p.buts_dom, p.buts_ext, m.score_dom, m.score_ext) as pt
      from public.pronos_joueurs j
      left join public.pronostics p on p.user_id = j.user_id
      left join public.pronos_matchs m on m.id = p.match_id and m.statut = 'finish'
    ), tot as (
      select user_id, pseudo,
             coalesce(sum(pt), 0) as points,
             count(*) filter (where pt = 3) as exacts,
             count(*) filter (where pt = 1) as bons,
             count(pt) as joues
      from pts group by user_id, pseudo
    )
    select rank() over (order by points desc, exacts desc), pseudo, points, exacts, bons, joues,
           user_id = auth.uid()
    from tot order by points desc, exacts desc, lower(pseudo)
  $$;

-- Recopie des matchs depuis le cache public de Score'n'co (120 jours avant et après aujourd'hui)
create or replace function public.pronos_sync() returns int
  language plpgsql security definer set search_path = public, extensions
  as $$
  declare
    eq record; code int; contenu text; rep jsonb; ev jsonb; nous jsonb; dom jsonb; ext jsonb; n int := 0;
    vus bigint[];
  begin
    -- Appel possible par pg_cron (sans utilisateur) ou par un admin connecté
    if auth.uid() is not null and not public.est_admin() then
      raise exception 'réservé aux administrateurs';
    end if;
    for eq in select * from public.pronos_equipes loop
      select r.status, r.content into code, contenu from extensions.http_get(format(
        'https://cache.scorenco.com/api/rest/cache/30/getweekevents/11a5b8b225efdc?clubId=%s&startDate=%s&endDate=%s',
        eq.club_id, to_char(current_date - 120, 'YYYY-MM-DD'), to_char(current_date + 120, 'YYYY-MM-DD'))) r;
      if code is distinct from 200 then
        raise warning 'pronos_sync : Score''n''co a répondu % pour le club %', code, eq.club_id;
        continue;
      end if;
      rep := contenu::jsonb;
      vus := '{}';
      for ev in select e.value from jsonb_array_elements(coalesce(rep -> 'competitions_event_detail_by_club_id_between_dates', '[]')) e loop
        continue when jsonb_typeof(ev -> 'teams') is distinct from 'array' or jsonb_array_length(ev -> 'teams') < 2;
        select t.value into nous from jsonb_array_elements(ev -> 'teams') t where (t.value ->> 'team_id')::bigint = eq.team_id limit 1;
        continue when nous is null;
        select t.value into dom from jsonb_array_elements(ev -> 'teams') t where t.value ->> 'role' = 'home' limit 1;
        select t.value into ext from jsonb_array_elements(ev -> 'teams') t where t.value is distinct from dom limit 1;
        continue when dom is null or ext is null;
        insert into public.pronos_matchs as m (id, team_id, coup_envoi, competition, statut, dom_nom, dom_logo,
                                               ext_nom, ext_logo, sms_dom, score_dom, score_ext, url, maj)
        values ((ev ->> 'id')::bigint, eq.team_id,
                coalesce((ev ->> 'time')::timestamptz, ((ev ->> 'date')::date)::timestamp at time zone 'Europe/Paris'),
                coalesce(ev ->> 'level_name', ''), ev ->> 'status',
                coalesce(dom ->> 'name_in_competition', '?'), dom ->> 'logo',
                coalesce(ext ->> 'name_in_competition', '?'), ext ->> 'logo',
                (dom ->> 'team_id')::bigint = eq.team_id,
                (dom ->> 'score')::smallint, (ext ->> 'score')::smallint, ev ->> 'url', now())
        on conflict (id) do update set coup_envoi = excluded.coup_envoi, competition = excluded.competition,
          statut = excluded.statut, dom_nom = excluded.dom_nom, dom_logo = excluded.dom_logo,
          ext_nom = excluded.ext_nom, ext_logo = excluded.ext_logo, sms_dom = excluded.sms_dom,
          score_dom = excluded.score_dom, score_ext = excluded.score_ext, url = excluded.url, maj = now();
        vus := vus || (ev ->> 'id')::bigint;
        n := n + 1;
      end loop;
      -- Score'n'co recrée parfois un match sous un nouvel identifiant : l'ancienne version disparaît de
      -- sa réponse. On reporte les pronos sur la version actuelle (mêmes équipes, même compétition),
      -- puis on supprime l'ancienne si elle n'était pas terminée. Rien n'est supprimé si la réponse est vide.
      continue when cardinality(vus) = 0;
      insert into public.pronostics (user_id, match_id, buts_dom, buts_ext)
      select distinct on (p.user_id, nv.id) p.user_id, nv.id, p.buts_dom, p.buts_ext
        from public.pronostics p
        join public.pronos_matchs vieux on vieux.id = p.match_id
        join public.pronos_matchs nv on nv.team_id = vieux.team_id and nv.id = any(vus) and nv.statut = 'to_come'
          and nv.dom_nom = vieux.dom_nom and nv.ext_nom = vieux.ext_nom and nv.competition = vieux.competition
       where vieux.team_id = eq.team_id and vieux.id <> all(vus) and vieux.statut is distinct from 'finish'
         and vieux.coup_envoi >= current_date - 120 and vieux.coup_envoi < current_date + 121
       order by p.user_id, nv.id, p.maj desc
      on conflict (user_id, match_id) do nothing;
      delete from public.pronos_matchs vieux
       where vieux.team_id = eq.team_id and vieux.id <> all(vus) and vieux.statut is distinct from 'finish'
         and vieux.coup_envoi >= current_date - 120 and vieux.coup_envoi < current_date + 121;
    end loop;
    return n;
  end $$;

alter table public.pronos_equipes enable row level security;
alter table public.pronos_matchs  enable row level security;
alter table public.pronos_joueurs enable row level security;
alter table public.pronostics     enable row level security;

revoke all on public.pronos_equipes, public.pronos_matchs, public.pronos_joueurs, public.pronostics from anon, authenticated;
grant select on public.pronos_equipes, public.pronos_matchs to anon, authenticated;
grant select, insert, update, delete on public.pronos_joueurs, public.pronostics to authenticated;
revoke all on function public.pronos_sync() from public, anon;
grant execute on function public.pronos_sync() to authenticated;
grant execute on function public.pronos_classement(), public.pronos_points(int, int, int, int), public.pronos_ouvert(bigint) to anon, authenticated;

drop policy if exists "pronos_equipes: lecture" on public.pronos_equipes;
create policy "pronos_equipes: lecture" on public.pronos_equipes for select to anon, authenticated using (true);
drop policy if exists "pronos_matchs: lecture" on public.pronos_matchs;
create policy "pronos_matchs: lecture" on public.pronos_matchs for select to anon, authenticated using (true);

-- Joueurs : chacun gère son pseudo ; un admin peut supprimer un pseudo inapproprié
drop policy if exists "pronos_joueurs: lecture" on public.pronos_joueurs;
create policy "pronos_joueurs: lecture" on public.pronos_joueurs for select to authenticated
  using (user_id = auth.uid() or public.est_admin());
drop policy if exists "pronos_joueurs: inscription" on public.pronos_joueurs;
create policy "pronos_joueurs: inscription" on public.pronos_joueurs for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "pronos_joueurs: pseudo" on public.pronos_joueurs;
create policy "pronos_joueurs: pseudo" on public.pronos_joueurs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "pronos_joueurs: suppression" on public.pronos_joueurs;
create policy "pronos_joueurs: suppression" on public.pronos_joueurs for delete to authenticated
  using (user_id = auth.uid() or public.est_admin());

-- Pronostics : les siens toujours ; ceux des autres une fois le match commencé
drop policy if exists "pronostics: lecture" on public.pronostics;
create policy "pronostics: lecture" on public.pronostics for select to authenticated
  using (user_id = auth.uid() or not public.pronos_ouvert(match_id));
drop policy if exists "pronostics: ajout" on public.pronostics;
create policy "pronostics: ajout" on public.pronostics for insert to authenticated
  with check (user_id = auth.uid() and public.pronos_ouvert(match_id));
drop policy if exists "pronostics: modification" on public.pronostics;
create policy "pronostics: modification" on public.pronostics for update to authenticated
  using (user_id = auth.uid() and public.pronos_ouvert(match_id))
  with check (user_id = auth.uid() and public.pronos_ouvert(match_id));
drop policy if exists "pronostics: retrait" on public.pronostics;
create policy "pronostics: retrait" on public.pronostics for delete to authenticated
  using (user_id = auth.uid() and public.pronos_ouvert(match_id));

-- L'heure d'enregistrement est toujours celle du serveur
create or replace function public.pronostics_maj() returns trigger language plpgsql as $$
  begin new.maj := now(); return new; end $$;
drop trigger if exists pronostics_maj on public.pronostics;
create trigger pronostics_maj before insert or update on public.pronostics
  for each row execute function public.pronostics_maj();

-- Synchronisation automatique toutes les 20 minutes, et une première fois tout de suite
select cron.schedule('pronos-sync', '*/20 * * * *', 'select public.pronos_sync()');
select public.pronos_sync() as matchs_recopies;
