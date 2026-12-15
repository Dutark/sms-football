-- Schéma Supabase du site SMS Football : comptes membres et photos de profil.
-- À exécuter une fois dans Supabase : SQL Editor → coller ce fichier → Run.
-- Ré-exécutable sans risque (create … if not exists / or replace / drop policy if exists).
--
-- Modèle de sécurité :
--   * tout le monde peut s'inscrire, mais un compte n'est relié à une fiche membre
--     (« membre » = slug du nom, ex. « emilie-daheron ») qu'après validation par un admin ;
--   * seul le compte validé d'un membre peut changer la photo de ce membre ;
--   * les admins sont listés dans public.admins (ajout uniquement en SQL, voir docs/supabase.md).

create table if not exists public.comptes (
  user_id    uuid primary key references auth.users on delete cascade,
  membre     text not null check (membre ~ '^[a-z0-9-]+$'),
  statut     text not null default 'en_attente' check (statut in ('en_attente', 'valide', 'refuse')),
  email      text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
-- Un membre ne peut avoir qu'un seul compte validé
create unique index if not exists comptes_un_valide_par_membre on public.comptes (membre) where statut = 'valide';

create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table if not exists public.avatars (
  membre     text primary key check (membre ~ '^[a-z0-9-]+$'),
  path       text not null,
  updated_at timestamptz not null default now()
);

create or replace function public.est_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

create or replace function public.mon_membre() returns text
  language sql stable security definer set search_path = public
  as $$ select membre from public.comptes where user_id = auth.uid() and statut = 'valide' $$;

alter table public.comptes enable row level security;
alter table public.admins  enable row level security;
alter table public.avatars enable row level security;

revoke all on public.comptes, public.admins, public.avatars from anon, authenticated;
grant select on public.avatars to anon, authenticated;
grant insert, update, delete on public.avatars to authenticated;
grant select, insert, update, delete on public.comptes to authenticated;
grant select on public.admins to authenticated;
grant execute on function public.est_admin(), public.mon_membre() to anon, authenticated;

-- comptes
drop policy if exists "comptes: lecture" on public.comptes;
create policy "comptes: lecture" on public.comptes for select to authenticated
  using (user_id = auth.uid() or public.est_admin());
drop policy if exists "comptes: demande" on public.comptes;
create policy "comptes: demande" on public.comptes for insert to authenticated
  with check (user_id = auth.uid() and statut = 'en_attente' and email = auth.jwt() ->> 'email');
drop policy if exists "comptes: validation admin" on public.comptes;
create policy "comptes: validation admin" on public.comptes for update to authenticated
  using (public.est_admin()) with check (public.est_admin());
drop policy if exists "comptes: suppression" on public.comptes;
create policy "comptes: suppression" on public.comptes for delete to authenticated
  using (public.est_admin() or (user_id = auth.uid() and statut <> 'valide'));

-- admins : chacun peut seulement savoir s'il est admin
drop policy if exists "admins: soi" on public.admins;
create policy "admins: soi" on public.admins for select to authenticated using (user_id = auth.uid());

-- avatars : lecture publique, écriture par le membre validé (et suppression par un admin)
drop policy if exists "avatars: lecture" on public.avatars;
create policy "avatars: lecture" on public.avatars for select to anon, authenticated using (true);
drop policy if exists "avatars: ajout" on public.avatars;
create policy "avatars: ajout" on public.avatars for insert to authenticated with check (membre = public.mon_membre());
drop policy if exists "avatars: modification" on public.avatars;
create policy "avatars: modification" on public.avatars for update to authenticated
  using (membre = public.mon_membre()) with check (membre = public.mon_membre());
drop policy if exists "avatars: suppression" on public.avatars;
create policy "avatars: suppression" on public.avatars for delete to authenticated
  using (membre = public.mon_membre() or public.est_admin());

-- Stockage des photos : bucket public en lecture, 2 Mo max, images uniquement.
-- Chaque fichier est rangé dans un dossier au nom du membre : « emilie-daheron/1734280000000.jpg ».
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars: depot" on storage.objects;
create policy "avatars: depot" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = public.mon_membre());
drop policy if exists "avatars: lecture proprietaire" on storage.objects;
create policy "avatars: lecture proprietaire" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = public.mon_membre() or public.est_admin()));
drop policy if exists "avatars: retrait" on storage.objects;
create policy "avatars: retrait" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = public.mon_membre() or public.est_admin()));
