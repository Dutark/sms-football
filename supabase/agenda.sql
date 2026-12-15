-- Agenda du club : des affiches d'événements publiées par les admins (page Mon compte)
-- et affichées sur la page d'accueil jusqu'au jour de l'événement inclus.
-- À exécuter après schema.sql : SQL Editor → coller ce fichier → Run. Ré-exécutable sans risque.
--
-- Sécurité : tout le monde voit les affiches ; seuls les admins (public.admins) en ajoutent ou en suppriment.

create table if not exists public.affiches (
  id         uuid primary key default gen_random_uuid(),
  titre      text not null check (char_length(btrim(titre)) between 2 and 80),
  date_evenement date not null,
  path       text not null unique,
  largeur    int check (largeur > 0),
  hauteur    int check (hauteur > 0),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists affiches_date on public.affiches (date_evenement);

alter table public.affiches enable row level security;
revoke all on public.affiches from anon, authenticated;
grant select on public.affiches to anon, authenticated;
grant insert, update, delete on public.affiches to authenticated;

drop policy if exists "affiches: lecture" on public.affiches;
create policy "affiches: lecture" on public.affiches for select to anon, authenticated using (true);
drop policy if exists "affiches: ajout admin" on public.affiches;
create policy "affiches: ajout admin" on public.affiches for insert to authenticated with check (public.est_admin());
drop policy if exists "affiches: modification admin" on public.affiches;
create policy "affiches: modification admin" on public.affiches for update to authenticated
  using (public.est_admin()) with check (public.est_admin());
drop policy if exists "affiches: suppression admin" on public.affiches;
create policy "affiches: suppression admin" on public.affiches for delete to authenticated using (public.est_admin());

-- Fichiers : bucket public en lecture, 5 Mo max, images uniquement ; écriture réservée aux admins
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('affiches', 'affiches', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "affiches: depot admin" on storage.objects;
create policy "affiches: depot admin" on storage.objects for insert to authenticated
  with check (bucket_id = 'affiches' and public.est_admin());
drop policy if exists "affiches: retrait admin" on storage.objects;
create policy "affiches: retrait admin" on storage.objects for delete to authenticated
  using (bucket_id = 'affiches' and public.est_admin());
drop policy if exists "affiches: lecture admin" on storage.objects;
create policy "affiches: lecture admin" on storage.objects for select to authenticated
  using (bucket_id = 'affiches' and public.est_admin());
