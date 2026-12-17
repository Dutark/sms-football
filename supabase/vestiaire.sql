-- Vestiaire : espace privé d'un groupe de joueurs (les Séniors pour commencer) : planning des séances,
-- matchs et activités, réponses présent / absent, composition des équipes A, B, C pour chaque match
-- et fil d'actualité. À exécuter après schema.sql.
-- SQL Editor → coller ce fichier → Run. Ré-exécutable sans risque.
--
-- Les joueurs appartiennent au groupe (Séniors), pas à une équipe : un joueur de C peut jouer en B
-- une semaine et revenir en C la suivante. Les équipes n'existent qu'au moment de composer un match.
--
-- Sécurité (appliquée par la base, pas par le navigateur) :
--   * rien n'est public : seuls les coachs du groupe et ses joueurs validés voient son planning,
--     les réponses et le fil d'actualité ;
--   * un coach est une fiche membre (slug, ex. « thibaud-mouchet ») listée dans vest_coachs :
--     il doit avoir un compte validé relié à cette fiche (page Mon compte) ;
--   * un joueur demande à rejoindre le groupe ; un coach valide ou refuse la demande ;
--   * seuls les coachs créent les événements, composent les équipes et écrivent dans le fil ;
--   * chaque joueur ne répond que pour lui, et seulement avant le début de l'événement ;
--   * les joueurs ne voient la composition d'un match qu'une fois publiée par un coach.

-- Première version (équipes séparées A / B / C) : remplacée une seule fois par celle-ci.
-- Les données de test de cette première version sont effacées.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'vest_coachs' and column_name = 'equipe') then
    drop table if exists public.vest_convocations, public.vest_reponses, public.vest_evenements,
                         public.vest_messages, public.vest_joueurs, public.vest_coachs, public.vest_equipes cascade;
    drop function if exists public.vest_coach(text), public.vest_membre(text), public.vest_coach_un(),
                            public.vest_membre_un(), public.vest_voit(text), public.vest_gere(text),
                            public.vest_equipe_de(bigint), public.vest_voit_evenement(bigint),
                            public.vest_peut_repondre(bigint), public.vest_compose(bigint, text),
                            public.vest_compo_visible(bigint) cascade;
  end if;
end $$;

-- Groupes de joueurs ouverts au vestiaire
create table if not exists public.vest_groupes (
  slug text primary key check (slug ~ '^[a-z0-9-]+$'),
  nom  text not null
);
insert into public.vest_groupes (slug, nom) values ('seniors', 'Séniors')
on conflict (slug) do update set nom = excluded.nom;

-- Équipes du groupe, pour composer les matchs (slug = celui de la page équipe du site)
create table if not exists public.vest_equipes (
  slug   text primary key check (slug ~ '^[a-z0-9-]+$'),
  groupe text not null references public.vest_groupes on delete cascade,
  nom    text not null,
  ordre  smallint not null default 0
);
insert into public.vest_equipes (slug, groupe, nom, ordre) values
  ('seniors-a', 'seniors', 'Séniors A', 1), ('seniors-b', 'seniors', 'Séniors B', 2), ('seniors-c', 'seniors', 'Séniors C', 3)
on conflict (slug) do update set groupe = excluded.groupe, nom = excluded.nom, ordre = excluded.ordre;

-- Coachs : fiches membres autorisées à gérer un groupe (ajout uniquement ici, en SQL)
create table if not exists public.vest_coachs (
  groupe text not null references public.vest_groupes on delete cascade,
  membre text not null check (membre ~ '^[a-z0-9-]+$'),
  primary key (groupe, membre)
);
insert into public.vest_coachs (groupe, membre) values ('seniors', 'thibaud-mouchet'), ('seniors', 'mylan-richard')
on conflict do nothing;

-- Joueurs : demande d'accès au groupe, validée par un coach
create table if not exists public.vest_joueurs (
  groupe     text not null references public.vest_groupes on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  nom        text not null check (nom = btrim(nom) and char_length(nom) between 2 and 40 and nom !~ '[<>&"]'),
  statut     text not null default 'en_attente' check (statut in ('en_attente', 'valide')),
  created_at timestamptz not null default now(),
  primary key (groupe, user_id)
);

-- Événements : séance, match ou activité du groupe
create table if not exists public.vest_evenements (
  id            bigint generated always as identity primary key,
  groupe        text not null references public.vest_groupes on delete cascade,
  type          text not null check (type in ('seance', 'match', 'activite')),
  titre         text not null check (char_length(btrim(titre)) between 2 and 80),
  debut         timestamptz not null,
  lieu          text not null default '' check (char_length(lieu) <= 120),
  details       text not null default '' check (char_length(details) <= 1000),
  compo_publiee boolean not null default false,
  auteur        uuid default auth.uid() references auth.users on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists vest_evenements_groupe_debut on public.vest_evenements (groupe, debut);

-- Réponses des joueurs à un événement
create table if not exists public.vest_reponses (
  evenement_id bigint not null references public.vest_evenements on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  reponse      text not null check (reponse in ('present', 'absent')),
  commentaire  text not null default '' check (char_length(commentaire) <= 140),
  maj          timestamptz not null default now(),
  primary key (evenement_id, user_id)
);

-- Composition des équipes d'un événement : chaque joueur retenu est placé dans une équipe du groupe
create table if not exists public.vest_convocations (
  evenement_id bigint not null references public.vest_evenements on delete cascade,
  user_id      uuid not null references auth.users on delete cascade,
  equipe       text not null references public.vest_equipes on delete cascade,
  primary key (evenement_id, user_id)
);

-- Fil d'actualité du groupe (messages des coachs)
create table if not exists public.vest_messages (
  id            bigint generated always as identity primary key,
  groupe        text not null references public.vest_groupes on delete cascade,
  auteur        uuid default auth.uid() references auth.users on delete set null,
  auteur_membre text,
  texte         text not null check (char_length(btrim(texte)) between 1 and 2000),
  created_at    timestamptz not null default now()
);
create index if not exists vest_messages_groupe_date on public.vest_messages (groupe, created_at desc);

-- L'utilisateur connecté est-il coach du groupe ?
create or replace function public.vest_coach(g text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_coachs c where c.groupe = g and c.membre = public.mon_membre()) $$;

-- … ou membre du groupe (coach, ou joueur validé) ?
create or replace function public.vest_membre(g text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select public.vest_coach(g) or exists (select 1 from public.vest_joueurs j
                                               where j.groupe = g and j.user_id = auth.uid() and j.statut = 'valide') $$;

-- Groupe d'un événement
create or replace function public.vest_groupe_de(ev bigint) returns text
  language sql stable security definer set search_path = public
  as $$ select groupe from public.vest_evenements where id = ev $$;

-- Un joueur validé du groupe peut-il encore répondre à cet événement ?
create or replace function public.vest_peut_repondre(ev bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e
                       join public.vest_joueurs j on j.groupe = e.groupe and j.user_id = auth.uid() and j.statut = 'valide'
                       where e.id = ev and e.debut > now()) $$;

-- Composition : un coach du groupe place un joueur dans une équipe de ce même groupe
create or replace function public.vest_compose(ev bigint, eq text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e join public.vest_equipes q on q.groupe = e.groupe
                       where e.id = ev and q.slug = eq and public.vest_coach(e.groupe)) $$;

-- Composition visible : par les coachs toujours, par les joueurs une fois publiée
create or replace function public.vest_compo_visible(ev bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e
                       where e.id = ev and (public.vest_coach(e.groupe) or (e.compo_publiee and public.vest_membre(e.groupe)))) $$;

alter table public.vest_groupes      enable row level security;
alter table public.vest_equipes      enable row level security;
alter table public.vest_coachs       enable row level security;
alter table public.vest_joueurs      enable row level security;
alter table public.vest_evenements   enable row level security;
alter table public.vest_reponses     enable row level security;
alter table public.vest_convocations enable row level security;
alter table public.vest_messages     enable row level security;

revoke all on public.vest_groupes, public.vest_equipes, public.vest_coachs, public.vest_joueurs, public.vest_evenements,
              public.vest_reponses, public.vest_convocations, public.vest_messages from anon, authenticated;
grant select on public.vest_groupes, public.vest_equipes, public.vest_coachs to authenticated;
grant select, insert, delete on public.vest_joueurs to authenticated;
grant update (statut) on public.vest_joueurs to authenticated;
grant select, insert, update, delete on public.vest_evenements to authenticated;
grant select, insert, delete on public.vest_reponses to authenticated;
grant update (reponse, commentaire) on public.vest_reponses to authenticated;
grant select, insert, delete on public.vest_convocations to authenticated;
grant update (equipe) on public.vest_convocations to authenticated;
grant select, insert, delete on public.vest_messages to authenticated;
revoke all on function public.vest_coach(text), public.vest_membre(text), public.vest_groupe_de(bigint),
                       public.vest_peut_repondre(bigint), public.vest_compose(bigint, text),
                       public.vest_compo_visible(bigint) from public, anon;
grant execute on function public.vest_coach(text), public.vest_membre(text), public.vest_groupe_de(bigint),
                          public.vest_peut_repondre(bigint), public.vest_compose(bigint, text),
                          public.vest_compo_visible(bigint) to authenticated;

drop policy if exists "vest_groupes: lecture" on public.vest_groupes;
create policy "vest_groupes: lecture" on public.vest_groupes for select to authenticated using (true);
drop policy if exists "vest_equipes: lecture" on public.vest_equipes;
create policy "vest_equipes: lecture" on public.vest_equipes for select to authenticated using (true);
drop policy if exists "vest_coachs: lecture" on public.vest_coachs;
create policy "vest_coachs: lecture" on public.vest_coachs for select to authenticated using (true);

-- Joueurs : chacun voit sa demande ; le groupe voit ses joueurs validés ; le coach voit aussi les demandes
drop policy if exists "vest_joueurs: lecture" on public.vest_joueurs;
create policy "vest_joueurs: lecture" on public.vest_joueurs for select to authenticated
  using (user_id = auth.uid() or public.vest_coach(groupe) or (statut = 'valide' and public.vest_membre(groupe)));
drop policy if exists "vest_joueurs: demande" on public.vest_joueurs;
create policy "vest_joueurs: demande" on public.vest_joueurs for insert to authenticated
  with check (user_id = auth.uid() and statut = 'en_attente');
drop policy if exists "vest_joueurs: validation" on public.vest_joueurs;
create policy "vest_joueurs: validation" on public.vest_joueurs for update to authenticated
  using (public.vest_coach(groupe)) with check (public.vest_coach(groupe));
drop policy if exists "vest_joueurs: depart" on public.vest_joueurs;
create policy "vest_joueurs: depart" on public.vest_joueurs for delete to authenticated
  using (user_id = auth.uid() or public.vest_coach(groupe));

-- Événements : lus par le groupe, gérés par ses coachs
drop policy if exists "vest_evenements: lecture" on public.vest_evenements;
create policy "vest_evenements: lecture" on public.vest_evenements for select to authenticated
  using (public.vest_membre(groupe));
drop policy if exists "vest_evenements: ajout" on public.vest_evenements;
create policy "vest_evenements: ajout" on public.vest_evenements for insert to authenticated
  with check (public.vest_coach(groupe));
drop policy if exists "vest_evenements: modification" on public.vest_evenements;
create policy "vest_evenements: modification" on public.vest_evenements for update to authenticated
  using (public.vest_coach(groupe)) with check (public.vest_coach(groupe));
drop policy if exists "vest_evenements: suppression" on public.vest_evenements;
create policy "vest_evenements: suppression" on public.vest_evenements for delete to authenticated
  using (public.vest_coach(groupe));

-- Réponses : visibles par le groupe ; chaque joueur validé gère la sienne avant le début
drop policy if exists "vest_reponses: lecture" on public.vest_reponses;
create policy "vest_reponses: lecture" on public.vest_reponses for select to authenticated
  using (public.vest_membre(public.vest_groupe_de(evenement_id)));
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

-- Composition : placée par les coachs ; lue par les joueurs une fois publiée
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

-- Fil d'actualité : lu par le groupe, écrit par ses coachs ; un coach peut retirer un message
drop policy if exists "vest_messages: lecture" on public.vest_messages;
create policy "vest_messages: lecture" on public.vest_messages for select to authenticated
  using (public.vest_membre(groupe));
drop policy if exists "vest_messages: ajout" on public.vest_messages;
create policy "vest_messages: ajout" on public.vest_messages for insert to authenticated
  with check (public.vest_coach(groupe));
drop policy if exists "vest_messages: suppression" on public.vest_messages;
create policy "vest_messages: suppression" on public.vest_messages for delete to authenticated
  using (public.vest_coach(groupe));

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
