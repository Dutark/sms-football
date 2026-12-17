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
--   * seuls les coachs créent les événements, composent les équipes et publient dans le fil ;
--     tous les membres du groupe (joueurs validés et coachs) peuvent commenter une publication ;
--   * chaque joueur (et chaque coach) ne répond que pour lui, et seulement avant le début de l'événement ;
--   * les joueurs ne voient la composition d'un match qu'une fois publiée par un coach ; la publication
--     est définitive (une seule fois, ex. le vendredi soir) : ensuite plus aucun changement d'équipe ;
--   * photos des joueurs : stockage privé (bucket « vestiaire »), visibles par le groupe seulement ;
--     chacun met la sienne, un coach peut mettre ou retirer celle de n'importe qui du groupe ;
--   * notifications : chaque appareil s'abonne pour son propre compte ; la liste des destinataires
--     et l'envoi sont réservés à la fonction vestiaire-push (clé service, jamais dans le navigateur).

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
-- Adversaire de chaque équipe pour un match : {"seniors-a": "Tiffauges (dom., 15h)", …}
alter table public.vest_evenements add column if not exists adversaires jsonb not null default '{}'::jsonb;
alter table public.vest_evenements drop constraint if exists vest_evenements_adversaires_check;
alter table public.vest_evenements add constraint vest_evenements_adversaires_check
  check (jsonb_typeof(adversaires) = 'object' and char_length(adversaires::text) <= 800);
-- Heure de rendez-vous de chaque équipe pour un match : {"seniors-a": "13:45", …}
create or replace function public.vest_heures_ok(j jsonb) returns boolean language sql immutable
  as $$ select jsonb_typeof(j) = 'object'
               and not exists (select 1 from jsonb_each(j) x
                               where jsonb_typeof(x.value) <> 'string' or x.value #>> '{}' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') $$;
alter table public.vest_evenements add column if not exists rendez_vous jsonb not null default '{}'::jsonb;
alter table public.vest_evenements drop constraint if exists vest_evenements_rendez_vous_check;
alter table public.vest_evenements add constraint vest_evenements_rendez_vous_check
  check (public.vest_heures_ok(rendez_vous) and char_length(rendez_vous::text) <= 400);
-- Heure du match et terrain de chaque équipe : {"seniors-a": "15:00"}, {"seniors-a": "domicile" | "exterieur"}
alter table public.vest_evenements add column if not exists coups_envoi jsonb not null default '{}'::jsonb;
alter table public.vest_evenements drop constraint if exists vest_evenements_coups_envoi_check;
alter table public.vest_evenements add constraint vest_evenements_coups_envoi_check
  check (public.vest_heures_ok(coups_envoi) and char_length(coups_envoi::text) <= 400);
create or replace function public.vest_terrains_ok(j jsonb) returns boolean language sql immutable
  as $$ select jsonb_typeof(j) = 'object'
               and not exists (select 1 from jsonb_each(j) x where x.value not in ('"domicile"'::jsonb, '"exterieur"'::jsonb)) $$;
alter table public.vest_evenements add column if not exists terrains jsonb not null default '{}'::jsonb;
alter table public.vest_evenements drop constraint if exists vest_evenements_terrains_check;
alter table public.vest_evenements add constraint vest_evenements_terrains_check
  check (public.vest_terrains_ok(terrains) and char_length(terrains::text) <= 400);
-- Stade de chaque équipe pour un match : {"seniors-a": "Stade de Tiffauges"}
create or replace function public.vest_textes_ok(j jsonb) returns boolean language sql immutable
  as $$ select jsonb_typeof(j) = 'object'
               and not exists (select 1 from jsonb_each(j) x
                               where jsonb_typeof(x.value) <> 'string' or char_length(x.value #>> '{}') > 120) $$;
alter table public.vest_evenements add column if not exists stades jsonb not null default '{}'::jsonb;
alter table public.vest_evenements drop constraint if exists vest_evenements_stades_check;
alter table public.vest_evenements add constraint vest_evenements_stades_check
  check (public.vest_textes_ok(stades) and char_length(stades::text) <= 1000);
-- Équipes qui jouent ce week-end (vide = toutes, pour les anciens matchs) et compétition de chacune
alter table public.vest_evenements add column if not exists equipes_jouent text[] not null default '{}';
alter table public.vest_evenements drop constraint if exists vest_evenements_equipes_jouent_check;
alter table public.vest_evenements add constraint vest_evenements_equipes_jouent_check
  check (cardinality(equipes_jouent) <= 10 and array_to_string(equipes_jouent, ',') ~ '^[a-z0-9,-]*$');
create or replace function public.vest_competition_nom(c text) returns text language sql immutable
  as $$ select case c when 'championnat' then 'Championnat' when 'amical' then 'Amical'
                      when 'coupe_vendee' then 'Coupe de Vendée' when 'challenge_vendee' then 'Challenge de Vendée'
                      when 'coupe_pdl' then 'Coupe Pays de la Loire' when 'coupe_france' then 'Coupe de France'
                      when 'challenge_reserves' then 'Challenge des réserves' end $$;
create or replace function public.vest_competitions_ok(j jsonb) returns boolean language sql immutable
  as $$ select jsonb_typeof(j) = 'object'
               and not exists (select 1 from jsonb_each(j) x
                               where jsonb_typeof(x.value) <> 'string' or public.vest_competition_nom(x.value #>> '{}') is null) $$;
alter table public.vest_evenements add column if not exists competitions jsonb not null default '{}'::jsonb;
alter table public.vest_evenements drop constraint if exists vest_evenements_competitions_check;
alter table public.vest_evenements add constraint vest_evenements_competitions_check
  check (public.vest_competitions_ok(competitions) and char_length(competitions::text) <= 400);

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

-- Un membre du groupe (joueur validé ou coach) peut-il encore répondre à cet événement ?
create or replace function public.vest_peut_repondre(ev bigint) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e
                       where e.id = ev and e.debut > now() and public.vest_membre(e.groupe)) $$;

-- Comptes des coachs du groupe (pour afficher leur nom à côté de leurs réponses), visibles par le groupe
create or replace function public.vest_staff(g text) returns table (user_id uuid, membre text)
  language sql stable security definer set search_path = public
  as $$ select c.user_id, c.membre from public.comptes c join public.vest_coachs v on v.membre = c.membre
       where v.groupe = g and c.statut = 'valide' and public.vest_membre(g) $$;

-- Composition : un coach du groupe place un joueur dans une équipe de ce même groupe qui joue ce
-- match, tant que les équipes ne sont pas publiées
create or replace function public.vest_compose(ev bigint, eq text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.vest_evenements e join public.vest_equipes q on q.groupe = e.groupe
                       where e.id = ev and q.slug = eq and not e.compo_publiee and public.vest_coach(e.groupe)
                         and (cardinality(e.equipes_jouent) = 0 or q.slug = any (e.equipes_jouent))) $$;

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
                       public.vest_compo_visible(bigint), public.vest_staff(text) from public, anon;
grant execute on function public.vest_coach(text), public.vest_membre(text), public.vest_groupe_de(bigint),
                          public.vest_peut_repondre(bigint), public.vest_compose(bigint, text),
                          public.vest_compo_visible(bigint), public.vest_staff(text) to authenticated;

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

-- Commentaires sous les publications du fil : écrits par tout membre du groupe (joueur validé ou coach),
-- lus par le groupe ; chacun retire les siens, un coach peut retirer n'importe lequel
create table if not exists public.vest_commentaires (
  id         bigint generated always as identity primary key,
  message_id bigint not null references public.vest_messages on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  texte      text not null check (char_length(btrim(texte)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists vest_commentaires_message on public.vest_commentaires (message_id, created_at);
alter table public.vest_commentaires enable row level security;
create or replace function public.vest_groupe_du_message(m bigint) returns text
  language sql stable security definer set search_path = public
  as $$ select groupe from public.vest_messages where id = m $$;
revoke all on function public.vest_groupe_du_message(bigint) from public, anon;
grant execute on function public.vest_groupe_du_message(bigint) to authenticated;
revoke all on public.vest_commentaires from anon, authenticated;
grant select, delete on public.vest_commentaires to authenticated;
grant insert (message_id, texte) on public.vest_commentaires to authenticated;
drop policy if exists "vest_commentaires: lecture" on public.vest_commentaires;
create policy "vest_commentaires: lecture" on public.vest_commentaires for select to authenticated
  using (public.vest_membre(public.vest_groupe_du_message(message_id)));
drop policy if exists "vest_commentaires: ajout" on public.vest_commentaires;
create policy "vest_commentaires: ajout" on public.vest_commentaires for insert to authenticated
  with check (user_id = auth.uid() and public.vest_membre(public.vest_groupe_du_message(message_id)));
drop policy if exists "vest_commentaires: retrait" on public.vest_commentaires;
create policy "vest_commentaires: retrait" on public.vest_commentaires for delete to authenticated
  using (user_id = auth.uid() or public.vest_coach(public.vest_groupe_du_message(message_id)));

-- ============================================================================================
-- Photos des joueurs et des coachs (privées : visibles uniquement par les membres du groupe)
-- Fichier : vestiaire/<groupe>/<user_id>/<horodatage>.jpg, dans un bucket NON public.
-- ============================================================================================
create table if not exists public.vest_photos (
  groupe  text not null references public.vest_groupes on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  path    text not null check (path ~ '^[a-z0-9-]+/[0-9a-f-]{36}/[0-9]{1,16}\.jpg$'),
  maj     timestamptz not null default now(),
  primary key (groupe, user_id),
  check (split_part(path, '/', 1) = groupe and split_part(path, '/', 2) = user_id::text)
);
alter table public.vest_photos enable row level security;

-- Qui peut changer la photo de « uid » dans le groupe g : lui-même s'il est membre, ou un coach du groupe
create or replace function public.vest_photo_ok(g text, uid text) returns boolean
  language sql stable security definer set search_path = public
  as $$ select (uid = auth.uid()::text and public.vest_membre(g)) or public.vest_coach(g) $$;
revoke all on function public.vest_photo_ok(text, text) from public, anon;
grant execute on function public.vest_photo_ok(text, text) to authenticated;

revoke all on public.vest_photos from anon, authenticated;
grant select, insert, delete on public.vest_photos to authenticated;
grant update (path) on public.vest_photos to authenticated;
drop policy if exists "vest_photos: lecture" on public.vest_photos;
create policy "vest_photos: lecture" on public.vest_photos for select to authenticated
  using (public.vest_membre(groupe));
drop policy if exists "vest_photos: ajout" on public.vest_photos;
create policy "vest_photos: ajout" on public.vest_photos for insert to authenticated
  with check (public.vest_photo_ok(groupe, user_id::text));
drop policy if exists "vest_photos: modification" on public.vest_photos;
create policy "vest_photos: modification" on public.vest_photos for update to authenticated
  using (public.vest_photo_ok(groupe, user_id::text)) with check (public.vest_photo_ok(groupe, user_id::text));
drop policy if exists "vest_photos: retrait" on public.vest_photos;
create policy "vest_photos: retrait" on public.vest_photos for delete to authenticated
  using (public.vest_photo_ok(groupe, user_id::text));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vestiaire', 'vestiaire', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "vestiaire: lecture" on storage.objects;
create policy "vestiaire: lecture" on storage.objects for select to authenticated
  using (bucket_id = 'vestiaire' and public.vest_membre((storage.foldername(name))[1]));
drop policy if exists "vestiaire: depot" on storage.objects;
create policy "vestiaire: depot" on storage.objects for insert to authenticated
  with check (bucket_id = 'vestiaire' and public.vest_photo_ok((storage.foldername(name))[1], (storage.foldername(name))[2]));
drop policy if exists "vestiaire: retrait" on storage.objects;
create policy "vestiaire: retrait" on storage.objects for delete to authenticated
  using (bucket_id = 'vestiaire' and public.vest_photo_ok((storage.foldername(name))[1], (storage.foldername(name))[2]));

-- Auteur, date et heure toujours fixés par le serveur
create or replace function public.vest_auteur() returns trigger
  language plpgsql security definer set search_path = public as $$
  begin
    if tg_table_name = 'vest_messages' then
      new.auteur := auth.uid(); new.auteur_membre := public.mon_membre(); new.created_at := now();
    elsif tg_table_name = 'vest_evenements' then
      if tg_op = 'INSERT' then new.auteur := auth.uid(); new.created_at := now();
      else
        new.auteur := old.auteur; new.created_at := old.created_at;
        -- Équipes publiées une seule fois : impossible de les masquer ensuite
        new.compo_publiee := old.compo_publiee or new.compo_publiee;
      end if;
    elsif tg_table_name = 'vest_commentaires' then
      new.user_id := auth.uid(); new.created_at := now();
    elsif tg_table_name in ('vest_reponses', 'vest_photos') then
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
drop trigger if exists vest_commentaires_auteur on public.vest_commentaires;
create trigger vest_commentaires_auteur before insert on public.vest_commentaires
  for each row execute function public.vest_auteur();
drop trigger if exists vest_photos_maj on public.vest_photos;
create trigger vest_photos_maj before insert or update on public.vest_photos
  for each row execute function public.vest_auteur();
drop trigger if exists vest_reponses_maj on public.vest_reponses;
create trigger vest_reponses_maj before insert or update on public.vest_reponses
  for each row execute function public.vest_auteur();

-- ============================================================================================
-- Notifications (appli installée) : nouvel événement, nouveau message, rappel du lundi 20h,
-- équipes publiées, rappel la veille du match à 21h aux joueurs convoqués et commentaire sous une
-- publication (prévient le coach qui l'a écrite).
-- Envoi par la fonction Supabase « vestiaire-push » (supabase/functions/vestiaire-push), appelée
-- par la base (pg_net) dès qu'une notification attend dans la file vest_notifs.
-- ============================================================================================
create extension if not exists pg_net;
create extension if not exists pg_cron with schema pg_catalog;

-- Appareils abonnés (un par navigateur / téléphone)
create table if not exists public.vest_abonnements (
  endpoint   text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  user_id    uuid not null references auth.users on delete cascade,
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
alter table public.vest_abonnements enable row level security;
revoke all on public.vest_abonnements from anon, authenticated;
grant select, delete on public.vest_abonnements to authenticated;
drop policy if exists "vest_abonnements: les siens" on public.vest_abonnements;
create policy "vest_abonnements: les siens" on public.vest_abonnements for select to authenticated using (user_id = auth.uid());
drop policy if exists "vest_abonnements: retrait" on public.vest_abonnements;
create policy "vest_abonnements: retrait" on public.vest_abonnements for delete to authenticated using (user_id = auth.uid());

-- S'abonner : l'appareil est rattaché au compte connecté (même s'il l'était à un autre compte avant)
create or replace function public.vest_abonner(p_endpoint text, p_p256dh text, p_auth text) returns void
  language plpgsql security definer set search_path = public as $$
  begin
    if auth.uid() is null then raise exception 'connexion requise' using errcode = '42501'; end if;
    insert into public.vest_abonnements (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  end $$;
revoke all on function public.vest_abonner(text, text, text) from public, anon;
grant execute on function public.vest_abonner(text, text, text) to authenticated;

-- File des notifications à envoyer (invisible depuis le site)
create table if not exists public.vest_notifs (
  id         bigint generated always as identity primary key,
  groupe     text not null references public.vest_groupes on delete cascade,
  type       text not null,
  titre      text not null,
  texte      text not null,
  cible      text not null default 'tous',
  auteur     uuid,
  created_at timestamptz not null default now(),
  envoyee_le timestamptz
);
-- type : evenement, message, rappel, compo, rappel_match, commentaire ; cible : tout le groupe, ceux qui
-- n'ont pas répondu, ou une seule personne (« joueur:<user_id> » : compositions, rappels de match, commentaires)
alter table public.vest_notifs drop constraint if exists vest_notifs_type_check;
alter table public.vest_notifs add constraint vest_notifs_type_check check (type in ('evenement', 'message', 'rappel', 'compo', 'rappel_match', 'commentaire'));
alter table public.vest_notifs drop constraint if exists vest_notifs_cible_check;
alter table public.vest_notifs add constraint vest_notifs_cible_check
  check (cible in ('tous', 'sans_reponse') or cible ~ '^joueur:[0-9a-f-]{36}$');
alter table public.vest_notifs enable row level security;
revoke all on public.vest_notifs from anon, authenticated;

-- Adresse de la fonction d'envoi (projet Supabase du site)
create or replace function public.vest_push_url() returns text language sql immutable
  as $$ select 'https://wcricczefadsdkksouns.supabase.co/functions/v1/vestiaire-push' $$;

-- Réveille la fonction d'envoi s'il y a des notifications en attente (sans jamais bloquer le site)
create or replace function public.vest_push_envoyer() returns void
  language plpgsql security definer set search_path = public as $$
  begin
    if exists (select 1 from public.vest_notifs where envoyee_le is null) then
      perform net.http_post(url := public.vest_push_url(), body := '{}'::jsonb,
                            headers := '{"Content-Type": "application/json"}'::jsonb);
    end if;
  exception when others then
    raise warning 'vest_push_envoyer : %', sqlerrm;
  end $$;
revoke all on function public.vest_push_envoyer() from public, anon, authenticated;

-- Nouvel événement / nouveau message : une notification en file, puis envoi
create or replace function public.vest_notifier() returns trigger
  language plpgsql security definer set search_path = public as $$
  declare types jsonb := '{"seance": "Séance", "match": "Match", "activite": "Activité"}';
  begin
    if tg_table_name = 'vest_evenements' then
      insert into public.vest_notifs (groupe, type, titre, texte, auteur)
      values (new.groupe, 'evenement', 'Nouveau au planning : ' || new.titre,
              '📅 ' || (types ->> new.type) || ' · ' || public.vest_jour_court(new.debut)
                || ' à ' || to_char(new.debut at time zone 'Europe/Paris', 'HH24"h"MI')
                || case when new.lieu <> '' then E'\n📍 ' || new.lieu else '' end
                || case when new.type = 'match' then E'\nDis si tu es disponible !' else E'\nMets ta présence !' end,
              new.auteur);
    else
      insert into public.vest_notifs (groupe, type, titre, texte, auteur)
      values (new.groupe, 'message',
              'Message de ' || coalesce(initcap(replace(new.auteur_membre, '-', ' ')), 'votre coach'),
              left(new.texte, 180), new.auteur);
    end if;
    return null;
  end $$;
create or replace function public.vest_notifier_envoi() returns trigger
  language plpgsql security definer set search_path = public as $$
  begin perform public.vest_push_envoyer(); return null; end $$;
drop trigger if exists vest_evenements_notif on public.vest_evenements;
create trigger vest_evenements_notif after insert on public.vest_evenements
  for each row execute function public.vest_notifier();
drop trigger if exists vest_evenements_notif_envoi on public.vest_evenements;
create trigger vest_evenements_notif_envoi after insert on public.vest_evenements
  for each statement execute function public.vest_notifier_envoi();
-- Mise en forme des notifications de match : jour court (« dim. 20/12 »), heure du match d'une équipe
-- (son heure à elle, sinon celle de l'événement) et infos sur plusieurs lignes :
--   🆚 Tiffauges · Coupe de France
--   📅 dim. 20/12 · ⏰ Match 15h00 · RDV 13h45
--   📍 Domicile · Stade de la Garenne
create or replace function public.vest_jour_court(t timestamptz) returns text language sql stable
  as $$ select (array['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'])[extract(isodow from t at time zone 'Europe/Paris')::int]
               || ' ' || to_char(t at time zone 'Europe/Paris', 'DD/MM') $$;
create or replace function public.vest_heure_match(e public.vest_evenements, s text) returns timestamptz language sql stable
  as $$ select coalesce(((e.debut at time zone 'Europe/Paris')::date + (e.coups_envoi ->> s)::time) at time zone 'Europe/Paris',
                        e.debut) $$;
create or replace function public.vest_infos_match(e public.vest_evenements, s text, avec_jour boolean) returns text
  language sql stable as $$
  select concat_ws(E'\n',
    case when adv is not null then '🆚 ' || concat_ws(' · ', adv, compet) else '🏆 ' || compet end,
    concat_ws(' · ', case when avec_jour then '📅 ' || public.vest_jour_court(coup) end,
              '⏰ Match ' || to_char(coup at time zone 'Europe/Paris', 'HH24"h"MI'),
              'RDV ' || replace(e.rendez_vous ->> s, ':', 'h')),
    '📍 ' || nullif(concat_ws(' · ', case e.terrains ->> s when 'domicile' then 'Domicile' when 'exterieur' then 'Extérieur' end,
                             nullif(btrim(e.stades ->> s), '')), ''))
  from (select nullif(btrim(e.adversaires ->> s), '') as adv, public.vest_competition_nom(e.competitions ->> s) as compet,
               public.vest_heure_match(e, s) as coup) x $$;
revoke all on function public.vest_infos_match(public.vest_evenements, text, boolean) from public, anon, authenticated;

-- Équipes publiées (match) : chaque joueur reçoit SA notification, retenu (avec l'adversaire) ou non.
-- « Non retenu » : joueurs validés non placés, sauf ceux qui avaient répondu indisponible.
create or replace function public.vest_compo_notifier() returns trigger
  language plpgsql security definer set search_path = public as $$
  declare r record; jour text := public.vest_jour_court(new.debut);
  begin
    if new.type <> 'match' or not new.compo_publiee or old.compo_publiee then return null; end if;
    for r in select c.user_id, q.slug, q.nom from public.vest_convocations c
             join public.vest_equipes q on q.slug = c.equipe where c.evenement_id = new.id loop
      insert into public.vest_notifs (groupe, type, titre, texte, cible)
      values (new.groupe, 'compo', '✅ Tu joues en ' || r.nom,
              public.vest_infos_match(new, r.slug, true), 'joueur:' || r.user_id);
    end loop;
    for r in select j.user_id from public.vest_joueurs j
             where j.groupe = new.groupe and j.statut = 'valide'
               and not exists (select 1 from public.vest_convocations c where c.evenement_id = new.id and c.user_id = j.user_id)
               and not exists (select 1 from public.vest_reponses x
                               where x.evenement_id = new.id and x.user_id = j.user_id and x.reponse = 'absent') loop
      insert into public.vest_notifs (groupe, type, titre, texte, cible)
      values (new.groupe, 'compo', 'Pas retenu cette fois',
              new.titre || ' · ' || jour || E'\nTu n''es pas dans les équipes. La composition est dans le vestiaire.',
              'joueur:' || r.user_id);
    end loop;
    return null;
  end $$;
drop trigger if exists vest_evenements_compo_notif on public.vest_evenements;
create trigger vest_evenements_compo_notif after update of compo_publiee on public.vest_evenements
  for each row execute function public.vest_compo_notifier();
drop trigger if exists vest_evenements_compo_envoi on public.vest_evenements;
create trigger vest_evenements_compo_envoi after update of compo_publiee on public.vest_evenements
  for each statement execute function public.vest_notifier_envoi();
-- Nouveau commentaire : le coach auteur de la publication est prévenu (sauf s'il se répond à lui-même)
create or replace function public.vest_commentaire_notifier() returns trigger
  language plpgsql security definer set search_path = public as $$
  declare m record; nom text;
  begin
    select groupe, auteur into m from public.vest_messages where id = new.message_id;
    if m.auteur is null or m.auteur = new.user_id then return null; end if;
    nom := coalesce((select j.nom from public.vest_joueurs j where j.groupe = m.groupe and j.user_id = new.user_id),
                    (select initcap(replace(c.membre, '-', ' ')) from public.comptes c where c.user_id = new.user_id),
                    'Un joueur');
    insert into public.vest_notifs (groupe, type, titre, texte, cible, auteur)
    values (m.groupe, 'commentaire', nom || ' a commenté ta publication', left(new.texte, 180),
            'joueur:' || m.auteur, new.user_id);
    return null;
  end $$;
drop trigger if exists vest_commentaires_notif on public.vest_commentaires;
create trigger vest_commentaires_notif after insert on public.vest_commentaires
  for each row execute function public.vest_commentaire_notifier();
drop trigger if exists vest_commentaires_notif_envoi on public.vest_commentaires;
create trigger vest_commentaires_notif_envoi after insert on public.vest_commentaires
  for each statement execute function public.vest_notifier_envoi();
drop trigger if exists vest_messages_notif on public.vest_messages;
create trigger vest_messages_notif after insert on public.vest_messages
  for each row execute function public.vest_notifier();
drop trigger if exists vest_messages_notif_envoi on public.vest_messages;
create trigger vest_messages_notif_envoi after insert on public.vest_messages
  for each statement execute function public.vest_notifier_envoi();

-- Rappel du lundi 20h (heure de Paris) : aux joueurs qui n'ont pas répondu à tout pour les 7 jours à venir
create or replace function public.vest_rappel_lundi() returns void
  language plpgsql security definer set search_path = public as $$
  declare g record;
  begin
    -- pg_cron tourne en heure UTC : la tâche passe à 18h et 19h UTC, on ne garde que 20h à Paris
    if extract(isodow from now() at time zone 'Europe/Paris') <> 1
       or extract(hour from now() at time zone 'Europe/Paris') <> 20 then
      return;
    end if;
    for g in select e.groupe, count(*) as n from public.vest_evenements e
             where e.debut > now() and e.debut < now() + interval '7 days' group by e.groupe loop
      insert into public.vest_notifs (groupe, type, titre, texte, cible)
      values (g.groupe, 'rappel', 'Tes présences de la semaine',
              g.n || case when g.n > 1 then ' événements' else ' événement' end
                  || ' cette semaine : indique si tu es présent ou absent dans le vestiaire.', 'sans_reponse');
    end loop;
    perform public.vest_push_envoyer();
  end $$;
revoke all on function public.vest_rappel_lundi() from public, anon, authenticated;

-- Rappel la veille du match à 21h (heure de Paris) : chaque joueur convoqué (équipes publiées) reçoit
-- un rappel pour SON match (match le dimanche → rappel le samedi à 21h), une seule fois par joueur
-- (vest_rappels_match). Équipes publiées après 21h la veille : pas de rappel.
create table if not exists public.vest_rappels_match (
  evenement_id bigint not null references public.vest_evenements on delete cascade,
  user_id      uuid not null references auth.users on delete cascade,
  envoye_le    timestamptz not null default now(),
  primary key (evenement_id, user_id)
);
alter table public.vest_rappels_match enable row level security;
revoke all on public.vest_rappels_match from anon, authenticated;
-- (p_maintenant : l'heure de passage, modifiable seulement pour les tests)
drop function if exists public.vest_rappel_match();
create or replace function public.vest_rappel_match(p_maintenant timestamptz default now()) returns void
  language plpgsql security definer set search_path = public as $$
  declare r record;
  begin
    -- pg_cron tourne en heure UTC : la tâche passe à 19h et 20h UTC, on ne garde que 21h à Paris
    if extract(hour from p_maintenant at time zone 'Europe/Paris') <> 21 then return; end if;
    for r in
      select e.id, e.groupe, c.user_id, q.nom, public.vest_infos_match(e, q.slug, false) as infos
      from public.vest_evenements e
      join public.vest_convocations c on c.evenement_id = e.id
      join public.vest_equipes q on q.slug = c.equipe
      where e.type = 'match' and e.compo_publiee
        and (e.debut at time zone 'Europe/Paris')::date = (p_maintenant at time zone 'Europe/Paris')::date + 1
        and not exists (select 1 from public.vest_rappels_match x where x.evenement_id = e.id and x.user_id = c.user_id)
    loop
      insert into public.vest_rappels_match (evenement_id, user_id) values (r.id, r.user_id);
      insert into public.vest_notifs (groupe, type, titre, texte, cible)
      values (r.groupe, 'rappel_match', '⚽ Demain, tu joues en ' || r.nom, r.infos, 'joueur:' || r.user_id);
    end loop;
    perform public.vest_push_envoyer();
  end $$;
revoke all on function public.vest_rappel_match(timestamptz) from public, anon, authenticated;

-- Pour la fonction d'envoi (clé service uniquement) : prend les notifications en attente…
create or replace function public.vest_notifs_a_envoyer() returns setof public.vest_notifs
  language sql security definer set search_path = public as $$
  update public.vest_notifs set envoyee_le = now() where envoyee_le is null returning * $$;
-- … et les appareils à prévenir : membres du groupe (joueurs validés et coachs), sauf l'auteur ;
-- pour le rappel, seulement les joueurs qui n'ont pas répondu à un événement des 7 prochains jours ;
-- pour « joueur:<id> », seulement cette personne (si elle est toujours membre du groupe)
create or replace function public.vest_destinataires(p_groupe text, p_cible text, p_exclu uuid)
  returns table (endpoint text, p256dh text, auth text)
  language sql stable security definer set search_path = public as $$
  with membres as (
    select j.user_id from public.vest_joueurs j where j.groupe = p_groupe and j.statut = 'valide'
      and (p_cible = 'tous' or p_cible = 'joueur:' || j.user_id or (p_cible = 'sans_reponse' and exists (
        select 1 from public.vest_evenements e
        where e.groupe = p_groupe and e.debut > now() and e.debut < now() + interval '7 days'
          and not exists (select 1 from public.vest_reponses r where r.evenement_id = e.id and r.user_id = j.user_id))))
    union
    select c.user_id from public.comptes c join public.vest_coachs v on v.membre = c.membre and v.groupe = p_groupe
    where c.statut = 'valide' and (p_cible = 'tous' or p_cible = 'joueur:' || c.user_id)
  )
  select a.endpoint, a.p256dh, a.auth from public.vest_abonnements a join membres m on m.user_id = a.user_id
  where p_exclu is null or a.user_id <> p_exclu $$;
revoke all on function public.vest_notifs_a_envoyer(), public.vest_destinataires(text, text, uuid) from public, anon, authenticated;
grant execute on function public.vest_notifs_a_envoyer(), public.vest_destinataires(text, text, uuid) to service_role;

-- Tâches planifiées : rappel du lundi, rappel la veille des matchs à 21h, et filet de sécurité si un envoi a échoué
select cron.schedule('vest-rappel-lundi', '0 18,19 * * 1', 'select public.vest_rappel_lundi()');
select cron.schedule('vest-push', '*/10 * * * *', 'select public.vest_push_envoyer()');
select cron.schedule('vest-rappel-match', '0 19,20 * * *', 'select public.vest_rappel_match()');
