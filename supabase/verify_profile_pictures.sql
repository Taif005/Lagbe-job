-- =============================================================================
-- Job Lagbe — verify migration 010 (profile pictures). Read-only.
-- Every row should say "ok".
-- =============================================================================
select 'bucket exists and is public' as check_name,
       case when exists (select 1 from storage.buckets where id = 'profile-pictures' and public) then 'ok' else 'MISSING / NOT PUBLIC' end as result
union all
select 'bucket limit is 5 MB',
       case when exists (select 1 from storage.buckets where id = 'profile-pictures' and file_size_limit = 5242880) then 'ok' else 'WRONG LIMIT' end
union all
select 'bucket allows only JPEG/PNG/WebP',
       case when exists (select 1 from storage.buckets where id = 'profile-pictures'
                         and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']
                         and cardinality(allowed_mime_types) = 3) then 'ok' else 'WRONG TYPES' end
union all
select 'own-folder storage policies',
       case when count(*) = 4 then 'ok' else 'MISSING (' || count(*) || '/4)' end
from pg_policies where schemaname = 'storage' and tablename = 'objects'
  and policyname in ('profile_pictures_insert_own', 'profile_pictures_select_own', 'profile_pictures_update_own', 'profile_pictures_delete_own')
union all
select 'profile_photo_url column exists',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'profile_photo_url') then 'ok' else 'MISSING' end
union all
select 'RLS on profiles',
       case when relrowsecurity then 'ok' else 'RLS OFF' end from pg_class where oid = 'public.profiles'::regclass;

-- Review all Storage policies (older broad policies would still apply, because policies are OR-ed):
-- select policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'storage' and tablename = 'objects';
