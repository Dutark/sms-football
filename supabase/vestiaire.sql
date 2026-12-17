-- Vestiaire : espace privé de chaque équipe (planning des séances, matchs et activités,
-- réponses présent / absent, fil d'actualité commun à toutes les équipes). À exécuter après schema.sql.
-- SQL Editor → coller ce fichier → Run. Ré-exécutable sans risque.
--
-- Sécurité (appliquée par la base, pas par le navigateur) :
--   * rien n'est public : seuls les coachs de l'équipe et ses joueurs validés voient son planning
--     et ses réponses ; le fil d'actualité et les événements « Tous les Séniors » (equipe vide)
--     sont communs : tous les coachs et joueurs validés les voient, et y répondent ;
--   * un coach est une fiche membre (slug, ex. « thibaud-mouchet ») listée dans vest_coachs :
--     il doit avoir un compte validé relié à cette fiche (page Mon compte) ;
--   * un joueur demande à rejoindre l'équipe ; un coach valide ou refuse la demande ;
--   * seuls les coachs créent les événements et écrivent dans le fil ;
--   * chaque joueur ne répond que pour lui, et seulement avant le début de l'événement ;
--   * les coachs composent les équipes d'un événement (vest_convocations) ; les joueurs ne voient
--     la composition qu'une fois publiée par un coach.

-- Équipes ouvertes au vestiaire (slug = celui de la page équipe du site)
create table if not exists public.vest_equipes (
  slug text primary key check (slug ~ '^[a-z0-9-]+$'),
  nom  text not null
);
insert into public.vest_equipes (slug, nom) values
  ('seniors-a', 'Séniors A'), ('seniors-b', 'Séniors B'), ('seniors-c', 'Séniors C')
on conflict (slug) do update set nom = excluded.nom;

-- Coachs : fiches membres autorisées à gérer une équipe (ajout uniquement ici, en SQL)
create table if not exists public.vest_coachs (
  equipe text not null references public.vest_equipes on delete cascade,
  membre text not null check (membre ~ '^[a-z0-9-]+$'),
  primary key (equipe, membre)
);
insert into public.vest_coachs (equipe, membre)
select e.slug, m.membre from public.vest_equipes e
cross join (values ('thibaud-mouchet'), ('mylan-richard')) m (membre)
where e.slug in ('seniors-a', 'seniors-b', 'seniors-c')
on conflict do nothing;

-- Joueurs : demande d'accès à une équipe, validée par un coach
create table if not exists public.vest_joueurs (
  equipe     text not null references public.vest_equipes on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  nom        text not null check (nom = btrim(nom) and char_length(nom) between 2 and 40 and nom !~ '[<>&"]'),
  statut     text not null default 'en_attente' check (statut in ('en_attente', 'valide')),
  created_at timestamptz not null default now(),
  primary key (equipe, user_id)
);

-- Événements : séance, match ou activité, pour une équipe ou pour tous les Séniors (equipe vide)
create table if not exists public.vest_evenements (
  id         bigint generated always as identity primary key,
  equipe     text references public.vest_equipes on delete cascade,
  type       text not null check (type in ('seance', 'match', 'activite')),
  titre      text not null check (char_length(btrim(titre)) between 2 and 80),
  debut      timestamptz not null,
  lieu       text not null default '' check (char_length(lieu) <= 120),
  details    text not null default '' check (char_length(details) <= 1000),
  auteur     uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);
alter table public.vest_evenements alter column equipe drop not null;
create index if not exists vest_evenements_equipe_debut on public.vest_evenements (equipe, debut);

-- Réponses des joueurs à un événement
create table if not exists public.vest_reponses (
  evenement_id bigint not null references public.vest_evenements on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  reponse      text not null check (reponse in ('present', 'absent')),
  commentaire  text not null default '' check (char_length(commentaire) <= 140),
  maj          timestamptz not null default now(),
  primary key (evenement_id, user_id)
);

-- Réponse « incertain » retirée : seuls présent et absent restent
delete from public.vest_reponses where reponse not in ('present', 'absent');
alter table public.vest_reponses drop constraint if exists vest_reponses_reponse_check;
alter table public.vest_reponses add constraint vest_reponses_reponse_check check (reponse in ('present', 'absent'));

-- Composition des équipes d'un événement (ex. les trois matchs Séniors du week-end) :
-- chaque joueur retenu est placé dans une équipe ; visible des joueurs une fois publiée
alter table public.vest_evenements add column if not exists compo_publiee boolean not null default false;
create table if not exists public.vest_convocations (
  evenement_id bigint not null references public.vest_evenements on delete cascade,
  user_id      uuid not null references auth.users on delete cascade,
  equipe       text not null references public.vest_equipes on delete cascade,
  primary key (evenement_id, user_id)
);

-- Fil d'actualité commun à toutes les équipes du vestiaire (messages des coachs ; equipe reste vide)
create table if not exists public.vest_messages (
  id            bigint generated always as identity primary key,
  equipe        text references public.vest_equipes on delete cascade,
  auteur        uuid default auth.uid() references auth.users on delete set null,
  auteur_membre text,
  texte         text not null check (char_length(btrim(texte)) between 1 and 2000),
  created_at    timestamptz not null default now()
);
alter table public.vest_messages alter column equipe drop not null;
update public.vest_messages set equipe = null where equipe is not null; -- anciens messages par équipe : versés au fil commun
create index if not exists vest_messages_equipe_date on public.vest_messages (equipe, created_at desc);

-- L'utilisateur connecté est-il coach de cette équipe ?
create or replace function public.vest_coach(e text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_coachs c where c.equipe = e and c.membre = public.mon_membre()) $$;

-- … ou membre de l'équipe (coach, ou joueur validé) ?
create or replace function public.vest_membre(e text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select public.vest_coach(e) or exists (select 1 from public.vest_joueurs j
                                               where j.equipe = e and j.user_id = auth.uid() and j.statut = 'valide') $$;

-- Coach d'au moins une équipe ? Membre d'au moins une équipe ? (pour le fil commun)
create or replace function public.vest_coach_un() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_coachs c where c.membre = public.mon_membre()) $$;
create or replace function public.vest_membre_un() returns boolean
  language sql stable security definer set search_path = public
  as $$ select public.vest_coach_un() or exists (select 1 from public.vest_joueurs j
                                                 where j.user_id = auth.uid() and j.statut = 'valide') $$;

-- Événements visibles : ceux de son équipe, et les événements communs (equipe vide) pour tout membre
create or replace function public.vest_voit(e text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select case when e is null then public.vest_membre_un() else public.vest_membre(e) end $$;
-- Gestion : coach de l'équipe, ou coach d'au moins une équipe pour un événement commun
create or replace function public.vest_gere(e text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select case when e is null then public.vest_coach_un() else public.vest_coach(e) end $$;

-- Équipe d'un événement et visibilité (pour les règles des réponses)
create or replace function public.vest_equipe_de(ev bigint) returns text
  language sql stable security definer set search_path = public
  as $$ select equipe from public.vest_evenements where id = ev $$;
create or replace function public.vest_voit_evenement(ev bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e where e.id = ev and public.vest_voit(e.equipe)) $$;

-- Un joueur validé (de l'équipe, ou de n'importe quelle équipe si l'événement est commun)
-- peut-il encore répondre à cet événement ?
create or replace function public.vest_peut_repondre(ev bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e
                       join public.vest_joueurs j on (e.equipe is null or j.equipe = e.equipe)
                                                  and j.user_id = auth.uid() and j.statut = 'valide'
                       where e.id = ev and e.debut > now()) $$;

alter table public.vest_equipes    enable row level security;
alter table public.vest_convocations enable row level security;
alter table public.vest_coachs     enable row level security;
alter table public.vest_joueurs    enable row level security;
alter table public.vest_evenements enable row level security;
alter table public.vest_reponses   enable row level security;
alter table public.vest_messages   enable row level security;

revoke all on public.vest_convocations from anon, authenticated;
grant select, insert, delete on public.vest_convocations to authenticated;
grant update (equipe) on public.vest_convocations to authenticated;
revoke all on public.vest_equipes, public.vest_coachs, public.vest_joueurs, public.vest_evenements,
              public.vest_reponses, public.vest_messages from anon, authenticated;
grant select on public.vest_equipes, public.vest_coachs to authenticated;
grant select, insert, delete on public.vest_joueurs to authenticated;
grant update (statut) on public.vest_joueurs to authenticated;
grant select, insert, update, delete on public.vest_evenements to authenticated;
grant select, insert, delete on public.vest_reponses to authenticated;
grant update (reponse, commentaire) on public.vest_reponses to authenticated;
grant select, insert, delete on public.vest_messages to authenticated;
revoke all on function public.vest_coach(text), public.vest_membre(text), public.vest_equipe_de(bigint),
                       public.vest_peut_repondre(bigint), public.vest_coach_un(), public.vest_membre_un(),
                       public.vest_voit(text), public.vest_gere(text), public.vest_voit_evenement(bigint) from public, anon;
grant execute on function public.vest_coach(text), public.vest_membre(text), public.vest_equipe_de(bigint),
                          public.vest_peut_repondre(bigint), public.vest_coach_un(), public.vest_membre_un(),
                          public.vest_voit(text), public.vest_gere(text), public.vest_voit_evenement(bigint) to authenticated;

drop policy if exists "vest_equipes: lecture" on public.vest_equipes;
create policy "vest_equipes: lecture" on public.vest_equipes for select to authenticated using (true);
drop policy if exists "vest_coachs: lecture" on public.vest_coachs;
create policy "vest_coachs: lecture" on public.vest_coachs for select to authenticated using (true);

-- Joueurs : chacun voit sa demande ; les membres voient les joueurs validés de toutes les équipes
-- (pour les événements communs) ; le coach voit aussi les demandes de son équipe
drop policy if exists "vest_joueurs: lecture" on public.vest_joueurs;
create policy "vest_joueurs: lecture" on public.vest_joueurs for select to authenticated
  using (user_id = auth.uid() or public.vest_coach(equipe) or (statut = 'valide' and public.vest_membre_un()));
drop policy if exists "vest_joueurs: demande" on public.vest_joueurs;
create policy "vest_joueurs: demande" on public.vest_joueurs for insert to authenticated
  with check (user_id = auth.uid() and statut = 'en_attente');
drop policy if exists "vest_joueurs: validation" on public.vest_joueurs;
create policy "vest_joueurs: validation" on public.vest_joueurs for update to authenticated
  using (public.vest_coach(equipe)) with check (public.vest_coach(equipe));
drop policy if exists "vest_joueurs: depart" on public.vest_joueurs;
create policy "vest_joueurs: depart" on public.vest_joueurs for delete to authenticated
  using (user_id = auth.uid() or public.vest_coach(equipe));

-- Événements : lus par l'équipe (ou par tous s'ils sont communs), gérés par les coachs
drop policy if exists "vest_evenements: lecture" on public.vest_evenements;
create policy "vest_evenements: lecture" on public.vest_evenements for select to authenticated
  using (public.vest_voit(equipe));
drop policy if exists "vest_evenements: ajout" on public.vest_evenements;
create policy "vest_evenements: ajout" on public.vest_evenements for insert to authenticated
  with check (public.vest_gere(equipe));
drop policy if exists "vest_evenements: modification" on public.vest_evenements;
create policy "vest_evenements: modification" on public.vest_evenements for update to authenticated
  using (public.vest_gere(equipe)) with check (public.vest_gere(equipe));
drop policy if exists "vest_evenements: suppression" on public.vest_evenements;
create policy "vest_evenements: suppression" on public.vest_evenements for delete to authenticated
  using (public.vest_gere(equipe));

-- Réponses : visibles par l'équipe ; chaque joueur validé gère la sienne avant le début
drop policy if exists "vest_reponses: lecture" on public.vest_reponses;
create policy "vest_reponses: lecture" on public.vest_reponses for select to authenticated
  using (public.vest_voit_evenement(evenement_id));
drop policy if exists "vest_reponses: ajout" on public.vest_reponses;
create policy "vest_reponses: ajout" on public.vest_reponses for insert to authenticated
  with check (user_id = auth.uid() and public.vest_peut_repondre(evenement_id));
drop policy if exists "vest_reponses: modification" on public.vest_reponses;
create policy "vest_reponses: modification" on public.vest_reponses for update to authenticated
  using (user_id = auth.uid() and public.vest_peut_repondre(evenement_id))
  with check (user_id = auth.uid() and public.vest_peut_repondre(evenement_id));
drop policy if exists "vest_reponses: retrait" on public.vest_reponses;
create policy "vest_reponses: retrait" on public.vest_reponses for delete to authenticated
  using (user_id = auth.uid() and public.vest_peut_repondre(evenement_id));

-- Fil d'actualité commun : lu par tous les membres, écrit par les coachs ; un coach peut retirer un message
drop policy if exists "vest_messages: lecture" on public.vest_messages;
create policy "vest_messages: lecture" on public.vest_messages for select to authenticated
  using (public.vest_membre_un());
drop policy if exists "vest_messages: ajout" on public.vest_messages;
create policy "vest_messages: ajout" on public.vest_messages for insert to authenticated
  with check (equipe is null and public.vest_coach_un());
drop policy if exists "vest_messages: suppression" on public.vest_messages;
create policy "vest_messages: suppression" on public.vest_messages for delete to authenticated
  using (public.vest_coach_un());

-- Composition : gérée par les coachs de l'événement ; lue par les joueurs une fois publiée.
-- L'équipe choisie doit être celle de l'événement (ou n'importe laquelle s'il est commun).
create or replace function public.vest_compose(ev bigint, eq text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e
                       where e.id = ev and public.vest_gere(e.equipe) and (e.equipe is null or e.equipe = eq)
                         and public.vest_coach(eq)) $$;
create or replace function public.vest_compo_visible(ev bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e
                       where e.id = ev and public.vest_voit(e.equipe) and (e.compo_publiee or public.vest_gere(e.equipe))) $$;
revoke all on function public.vest_compose(bigint, text), public.vest_compo_visible(bigint) from public, anon;
grant execute on function public.vest_compose(bigint, text), public.vest_compo_visible(bigint) to authenticated;

drop policy if exists "vest_convocations: lecture" on public.vest_convocations;
create policy "vest_convocations: lecture" on public.vest_convocations for select to authenticated
  using (public.vest_compo_visible(evenement_id));
drop policy if exists "vest_convocations: ajout" on public.vest_convocations;
create policy "vest_convocations: ajout" on public.vest_convocations for insert to authenticated
  with check (public.vest_compose(evenement_id, equipe));
drop policy if exists "vest_convocations: modification" on public.vest_convocations;
create policy "vest_convocations: modification" on public.vest_convocations for update to authenticated
  using (public.vest_compose(evenement_id, equipe)) with check (public.vest_compose(evenement_id, equipe));
drop policy if exists "vest_convocations: suppression" on public.vest_convocations;
create policy "vest_convocations: suppression" on public.vest_convocations for delete to authenticated
  using (public.vest_compose(evenement_id, equipe));

-- Auteur, date et heure toujours fixés par le serveur
create or replace function public.vest_auteur() returns trigger
  language plpgsql security definer set search_path = public as $$
  begin
    if tg_table_name = 'vest_messages' then
      new.auteur := auth.uid(); new.auteur_membre := public.mon_membre(); new.created_at := now();
    elsif tg_table_name = 'vest_evenements' then
      if tg_op = 'INSERT' then new.auteur := auth.uid(); new.created_at := now();
      else new.auteur := old.auteur; new.created_at := old.created_at; end if;
    elsif tg_table_name = 'vest_reponses' then
      new.maj := now();
    end if;
    return new;
  end $$;
drop trigger if exists vest_messages_auteur on public.vest_messages;
create trigger vest_messages_auteur before insert on public.vest_messages
  for each row execute function public.vest_auteur();
drop trigger if exists vest_evenements_auteur on public.vest_evenements;
create trigger vest_evenements_auteur before insert or update on public.vest_evenements
  for each row execute function public.vest_auteur();
drop trigger if exists vest_reponses_maj on public.vest_reponses;
create trigger vest_reponses_maj before insert or update on public.vest_reponses
  for each row execute function public.vest_auteur();
