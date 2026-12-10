-- AI edits in the proposal editor (M3 step 4). An accepted AI change is saved at once as its own
-- history entry, labelled with what was asked ("Shorter, 3 of 4 changes"), so it can be found
-- and restored. Typing after it starts a new autosave entry.
alter type public.document_version_source add value 'ai_edit';
alter table public.document_versions
  add column label text check (char_length(label) <= 120);

create function public.save_ai_edit(
  p_document_id uuid,
  p_base_version integer,
  p_subject text,
  p_content jsonb,
  p_label text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  doc public.documents;
begin
  select * into doc from public.documents d where d.id = p_document_id for update;
  if doc.id is null or not app.is_member(doc.workspace_id) then
    raise exception 'document not found' using errcode = '42501';
  end if;
  if doc.version <> p_base_version then
    raise exception 'changed since version %', p_base_version using errcode = '40001';
  end if;
  update public.documents d
    set subject = nullif(btrim(p_subject), ''), content = p_content, version = d.version + 1,
        updated_by = auth.uid()
    where d.id = doc.id
    returning * into doc;
  insert into public.document_versions
    (workspace_id, document_id, version, source, subject, content, label, created_by)
  values (doc.workspace_id, doc.id, doc.version, 'ai_edit', doc.subject, doc.content,
          left(btrim(p_label), 120), auth.uid());
  return doc.version;
end;
$$;
revoke all on function public.save_ai_edit(uuid, integer, text, jsonb, text) from public, anon;
grant execute on function public.save_ai_edit(uuid, integer, text, jsonb, text) to authenticated;
