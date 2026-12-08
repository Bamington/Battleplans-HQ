-- Files a store or club attaches to what it writes.
--
-- A page of game aids wants to hand out the aids themselves: a scoring card, a
-- pack of missions, the club's hobby standards as a printable sheet. Until now
-- a page could only LINK to a file kept somewhere else. This gives a location
-- a place of its own to keep them.
--
--   bucket: location-files/<location id>/<stamp>-<file name>.pdf
--
-- PDF ONLY, 10 MB. The bucket is public and anything in it is served from our
-- domain's storage, so it takes the one format these documents come in rather
-- than "any file". The editor checks both before uploading; this is the
-- backstop.
--
-- WHO MAY WRITE: the location's admins, into the location's own folder — the
-- rule location-icons already uses (administers_location_folder). They may
-- also delete what is in that folder. Nobody may overwrite: a file's address
-- is pasted into a page and shared, so it must keep meaning the same file.
--
-- READING is public, like every other bucket a profile draws from. A file is
-- reachable by its address whether or not the page naming it is published;
-- the address is unguessable, and a draft's attachment is no more secret than
-- a draft's cover image already is.
--
-- Additive only; safe on the shared database ahead of any deploy.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('location-files', 'location-files', true, 10485760, array['application/pdf'])
on conflict (id) do update
   set public             = excluded.public,
       file_size_limit    = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Location files are public" on storage.objects;
create policy "Location files are public"
    on storage.objects for select
    using (bucket_id = 'location-files');

drop policy if exists "Location admins upload their own files" on storage.objects;
create policy "Location admins upload their own files"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'location-files'
        and public.administers_location_folder(name)
    );

drop policy if exists "Location admins delete their own files" on storage.objects;
create policy "Location admins delete their own files"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'location-files'
        and public.administers_location_folder(name)
    );
