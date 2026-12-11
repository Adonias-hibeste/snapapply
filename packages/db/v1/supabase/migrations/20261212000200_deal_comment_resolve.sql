-- Resolving client comments (M5 step 8). The freelancer marks a comment resolved once it is
-- answered or the change is made, and can reopen it. The client's page shows which are resolved.

create function public.resolve_deal_comment(p_comment_id uuid, p_resolved boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select c.workspace_id into ws from public.deal_comments c where c.id = p_comment_id;
  if ws is null or not app.is_member(ws) then
    raise exception 'comment not found' using errcode = 'P0002';
  end if;
  update public.deal_comments
    set resolved_at = case when p_resolved then coalesce(resolved_at, now()) end
    where id = p_comment_id;
end;
$$;
revoke all on function public.resolve_deal_comment(uuid, boolean) from public, anon;
grant execute on function public.resolve_deal_comment(uuid, boolean) to authenticated;

-- The client's view, now saying which comments are resolved.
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
  left join lateral (
    select m.user_id from public.members m
    where m.workspace_id = ds.workspace_id order by (m.role = 'owner') desc, m.created_at limit 1
  ) owner on true
  left join public.profiles pr on pr.workspace_id = ds.workspace_id and pr.user_id = owner.user_id
  where ds.id is not null;
$$;
