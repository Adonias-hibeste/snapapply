-- Contracts (M5 step 4, D67). The contract is one more deal document, made of clauses from the
-- library in packages/core/src/deal/contract.ts. It starts when the user picks a template, so
-- it is added to a deal pack that already exists, not in start_deal_pack.
alter type public.document_kind add value 'contract';

-- Adds a deal document from a template. Calling it again returns the document that is there
-- and changes nothing, so a double click is harmless.
create function public.add_deal_document(
  p_application_id uuid,
  p_kind public.document_kind,
  p_content jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  doc_id uuid;
begin
  select d.workspace_id into ws from public.deal_packs d where d.application_id = p_application_id;
  if ws is null or not app.is_member(ws) then
    raise exception 'deal pack not found' using errcode = '42501';
  end if;
  if p_kind::text not in ('budget', 'timeline', 'contract') then
    raise exception 'not a deal document' using errcode = '22023';
  end if;
  insert into public.documents (workspace_id, application_id, kind, content, updated_by)
    values (ws, p_application_id, p_kind, p_content, auth.uid())
    on conflict (application_id, kind) do nothing
    returning id into doc_id;
  if doc_id is null then
    select d.id into doc_id from public.documents d
      where d.application_id = p_application_id and d.kind = p_kind;
    return doc_id;
  end if;
  insert into public.document_versions
    (workspace_id, document_id, version, source, content, created_by)
  values (ws, doc_id, 1, 'template', p_content, auth.uid());
  return doc_id;
end;
$$;

revoke all on function public.add_deal_document(uuid, public.document_kind, jsonb) from public, anon;
grant execute on function public.add_deal_document(uuid, public.document_kind, jsonb) to authenticated;
