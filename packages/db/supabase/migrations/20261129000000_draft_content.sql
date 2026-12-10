alter table drafts add column content jsonb not null default '{}'::jsonb;
alter table drafts add column incoming text;

alter table messages add constraint messages_telegram_unique unique (telegram_message_id);

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
