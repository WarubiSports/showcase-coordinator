-- Check-in photos of showcase players (808 Futbol Club showcase, 29 and 30.12.2026): one private storage folder.
-- TARGET: Warubi Core (wwomwawpxmkrykybpqok). Additive: one new row in storage.buckets, nothing else changes.
-- Private and without any storage policy on purpose: the players are minors, so neither the public key nor a
-- signed-in user can read, list or write here. Only the coordinator's server (service role) can, and it serves a
-- photo only to the event's private organizer link or a staff login.
-- Path: <event_id>/<player_id>.<id of the photo it replaces, or first>.jpg, one photo per player at rest: a retake is
-- a new file and the replaced one is removed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('showcase-checkin', 'showcase-checkin', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- Rollback: empty the bucket through the Storage API or dashboard first (it deletes the photos), then remove the
-- bucket there. Storage refuses direct SQL deletes.
