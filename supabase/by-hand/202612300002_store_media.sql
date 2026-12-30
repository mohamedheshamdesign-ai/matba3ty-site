-- Run by the owner in the SQL editor of the live project. It is kept out of
-- supabase/migrations so no connected service can run it on its own.
--
-- A private place for the pictures and short videos uploaded in the dashboard.
-- Until it exists the shop keeps saving them inside its own data, as before.
-- Only the server can read or write it: there is no public address and no
-- policy for anyone else. Pictures are still served by /api/v1/media/<id>.
-- Additive only, and running it twice changes nothing.
--
-- Rollback: first go back to a release that still reads this place, never an
-- older one, while any picture is kept here. An empty bucket can be deleted
-- from the Storage page.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-media', 'store-media', false, 1048576, array['image/webp', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;
