-- =============================================================================
-- Job Lagbe — Profile picture uploads (applicants and recruiters)
-- File: supabase/migrations/20261211_010_profile_pictures.sql
--
-- WHAT THIS DOES (no tables or columns are added):
--   1. Creates (or updates) the Storage bucket "profile-pictures":
--        public = true          → pictures load with a normal image link,
--                                 like the existing profiles.profile_photo_url
--        file_size_limit = 5 MB → enforced by Supabase, not just the browser
--        allowed types          → image/jpeg, image/png, image/webp only
--   2. Storage policies: a signed-in user may upload, replace, list and
--      delete files ONLY inside their own folder "<their user id>/…".
--      Nobody can write into or delete from another user's folder.
--   3. Reuses the existing nullable column profiles.profile_photo_url to store
--      the picture's public URL. Existing profile policies (users update only
--      their own row; admins keep their rights) are unchanged.
--
-- PUBLIC BUCKET NOTE: anyone who has a picture's URL can view that picture.
-- That matches how profile photos are already used (shown to recruiters,
-- admins and in headers through plain image links). Do not upload anything
-- private as a profile picture. Resumes stay in the separate PRIVATE bucket.
--
-- Safe to run more than once. RLS is not disabled anywhere.
-- =============================================================================

begin;

-- 1. Bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-pictures', 'profile-pictures', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Policies (folder name must equal the signed-in user's id)
drop policy if exists "profile_pictures_insert_own" on storage.objects;
create policy "profile_pictures_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "profile_pictures_select_own" on storage.objects;
create policy "profile_pictures_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "profile_pictures_update_own" on storage.objects;
create policy "profile_pictures_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "profile_pictures_delete_own" on storage.objects;
create policy "profile_pictures_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'profile-pictures' and (storage.foldername(name))[1] = auth.uid()::text);

commit;
