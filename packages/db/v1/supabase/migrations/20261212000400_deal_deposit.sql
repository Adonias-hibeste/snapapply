-- M5 step 10: deposit instructions and "Mark deposit received" (D73).
-- How the client pays lives in the deal data (`payment.instructions`), never sent to the AI; the
-- client's page reads it from the live deal pack, since it is not part of what is signed. The freelancer marks the deposit received on a
-- version the client has accepted or both have signed; a mistake can be undone. The client's
-- page shows it. Moving the stage on these events comes in step 12.

alter table public.deal_sends
  add column deposit_received_at timestamptz,
  add column deposit_received_by uuid references auth.users (id) on delete set null;

create function public.mark_deposit_received(p_send_id uuid, p_received boolean)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  select * into ds from public.deal_sends s where s.id = p_send_id for update;
  if ds.id is null or not app.is_member(ds.workspace_id) then
    raise exception 'version not found' using errcode = '42501';
  end if;
  -- A version with a contract is agreed once both have signed; one without, once accepted.
  if (ds.documents ? 'contract' and ds.completed_at is null)
     or (not ds.documents ? 'contract' and ds.accepted_at is null) then
    raise exception 'not agreed yet' using errcode = '55000';
  end if;
  if p_received = (ds.deposit_received_at is not null) then
    return ds.deposit_received_at;
  end if;
  update public.deal_sends set
    deposit_received_at = case when p_received then now() end,
    deposit_received_by = case when p_received then auth.uid() end
  where id = ds.id
  returning * into ds;
  insert into public.audit_events (workspace_id, actor_user_id, action, target_type, target_id, data)
    values (ds.workspace_id, auth.uid(),
            case when p_received then 'deal.deposit_received' else 'deal.deposit_unmarked' end,
            'deal_send', ds.id::text, jsonb_build_object('version', ds.n));
  return ds.deposit_received_at;
end;
$$;
revoke all on function public.mark_deposit_received(uuid, boolean) from public, anon;
grant execute on function public.mark_deposit_received(uuid, boolean) to authenticated;

create or replace function public.deal_view(p_token_hash bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'link_id', ds.share_link_id,
    'send_id', ds.id,
    'n', ds.n,
    'theme', ds.theme,
    'data', ds.data,
    'documents', ds.documents,
    'client_addons', to_jsonb(ds.client_addons),
    'accepted_at', ds.accepted_at,
    'accepted_name', ds.accepted_name,
    'accepted_addons', to_jsonb(ds.accepted_addons),
    'frozen', ds.frozen_at is not null,
    'sha256', encode(ds.signed_hash, 'hex'),
    'completed_at', ds.completed_at,
    'deposit_received_at', ds.deposit_received_at,
    -- From the live deal pack, not the version: how to pay is not part of what is signed, so a
    -- corrected bank detail needs no new signature.
    'payment_instructions', coalesce(dp.data #>> '{payment,instructions}', ''),
    'signatures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'party', s.party, 'name', s.name, 'method', s.method, 'drawing', s.drawing,
          'signed_at', s.signed_at) order by s.signed_at)
      from public.deal_signatures s where s.deal_send_id = ds.id), '[]'),
    'job_title', j.title,
    'company', j.company,
    'name', pr.display_name,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'doc_kind', c.doc_kind, 'author_name', c.author_name, 'body', c.body,
          'created_at', c.created_at, 'resolved', c.resolved_at is not null) order by c.created_at, c.id)
      from public.deal_comments c
      join public.deal_sends cs on cs.id = c.deal_send_id
      -- Every version on this link; a link turned off takes its comments with it.
      where cs.share_link_id = ds.share_link_id), '[]')
  )
  from app.deal_send_for(p_token_hash) ds
  join public.applications a on a.id = ds.application_id
  join public.jobs j on j.id = a.job_id
  left join public.deal_packs dp on dp.application_id = ds.application_id
  left join lateral (
    select m.user_id from public.members m
    where m.workspace_id = ds.workspace_id order by (m.role = 'owner') desc, m.created_at limit 1
  ) owner on true
  left join public.profiles pr on pr.workspace_id = ds.workspace_id and pr.user_id = owner.user_id
  where ds.id is not null;
$$;
