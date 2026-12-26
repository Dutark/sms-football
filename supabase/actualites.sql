-- Actualités du club : courts articles (titre, texte, photo facultative) publiés par les admins
-- depuis la page Mon compte, affichés sur la page d'accueil (les 3 derniers) et sur actualites.html.
-- À exécuter après schema.sql : SQL Editor → coller ce fichier → Run. Ré-exécutable sans risque.
--
-- Sécurité : tout le monde lit les actualités ; seuls les admins (public.admins) en publient, modifient ou suppriment.

create table if not exists public.actualites (
  id         uuid primary key default gen_random_uuid(),
  titre      text not null check (char_length(btrim(titre)) between 2 and 100),
  texte      text not null check (char_length(btrim(texte)) between 1 and 5000),
  path       text unique,
  largeur    int check (largeur > 0),
  hauteur    int check (hauteur > 0),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists actualites_date on public.actualites (created_at desc);

alter table public.actualites enable row level security;
revoke all on public.actualites from anon, authenticated;
grant select on public.actualites to anon, authenticated;
grant insert, update, delete on public.actualites to authenticated;

drop policy if exists "actualites: lecture" on public.actualites;
create policy "actualites: lecture" on public.actualites for select to anon, authenticated using (true);
drop policy if exists "actualites: ajout admin" on public.actualites;
create policy "actualites: ajout admin" on public.actualites for insert to authenticated with check (public.est_admin());
drop policy if exists "actualites: modification admin" on public.actualites;
create policy "actualites: modification admin" on public.actualites for update to authenticated
  using (public.est_admin()) with check (public.est_admin());
drop policy if exists "actualites: suppression admin" on public.actualites;
create policy "actualites: suppression admin" on public.actualites for delete to authenticated using (public.est_admin());

-- Photos : bucket public en lecture, 5 Mo max, images uniquement ; écriture réservée aux admins
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('actualites', 'actualites', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "actualites: depot admin" on storage.objects;
create policy "actualites: depot admin" on storage.objects for insert to authenticated
  with check (bucket_id = 'actualites' and public.est_admin());
drop policy if exists "actualites: retrait admin" on storage.objects;
create policy "actualites: retrait admin" on storage.objects for delete to authenticated
  using (bucket_id = 'actualites' and public.est_admin());
drop policy if exists "actualites: lecture admin" on storage.objects;
create policy "actualites: lecture admin" on storage.objects for select to authenticated
  using (bucket_id = 'actualites' and public.est_admin());
