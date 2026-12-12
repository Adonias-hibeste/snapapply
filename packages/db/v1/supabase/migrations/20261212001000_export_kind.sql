-- M6 step 4: a notification kind for a finished data export (own migration: a new enum value
-- is usable only after the change that adds it is committed).
alter type public.notification_kind add value if not exists 'export_ready';
