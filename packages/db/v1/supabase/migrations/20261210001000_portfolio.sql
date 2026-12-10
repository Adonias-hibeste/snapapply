-- Portfolio (M2 step 5): project images in a private bucket, reviews with their source, and
-- matching projects to a job with full-text search (no embeddings, no extra service).

-- True when every path starts with the folder (checks cannot use subqueries directly).
create function app.paths_in_folder(paths text[], folder text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(starts_with(p, folder)), true) from unnest(paths) p;
$$;

-- Up to six images per project, stored under the workspace's folder.
alter table public.portfolio_items
  add constraint portfolio_items_image_count check (cardinality(image_paths) <= 6),
  add constraint portfolio_items_images_in_workspace check (
    app.paths_in_folder(image_paths, workspace_id::text || '/'));

-- Reviews: a real person's words, from a page anyone can check.
alter table public.reviews
  add constraint reviews_source_url_size check (char_length(source_url) <= 2000),
  add constraint reviews_author_title_size check (char_length(author_title) <= 120);
create index reviews_item_idx on public.reviews (portfolio_item_id) where portfolio_item_id is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio', 'portfolio', false, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "members read portfolio files" on storage.objects
  for select to authenticated
  using (bucket_id = 'portfolio' and app.is_member(((storage.foldername(name))[1])::uuid));
create policy "members add portfolio files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'portfolio' and app.is_member(((storage.foldername(name))[1])::uuid));
create policy "members remove portfolio files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'portfolio' and app.is_member(((storage.foldername(name))[1])::uuid));

-- The Ready projects of a workspace that best match some job terms, best first. Text search over
-- title, what was built, the problem and result, the stack and tags (English stemming, so
-- "apps" finds "app"), plus a bonus for each stack item or tag named exactly in the terms.
-- Runs as the caller: row-level security still decides which projects can be seen.
create function public.match_projects(workspace_id uuid, terms text[], max_results int default 8)
returns table (project_id uuid, rank real)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select websearch_to_tsquery('english', array_to_string(
      array(select '"' || replace(t, '"', '') || '"' from unnest(terms) t where length(trim(t)) > 1),
      ' or ')) as query,
      array(select lower(trim(t)) from unnest(terms) t) as words
  )
  select p.id,
    (ts_rank(
        setweight(to_tsvector('english', p.title), 'A')
        || setweight(to_tsvector('english', array_to_string(p.stack || p.tags, ' ')), 'A')
        || setweight(to_tsvector('english', p.built || ' ' || p.problem || ' ' || p.result), 'B'),
        q.query)
      + 0.2 * (select count(*) from unnest(p.stack || p.tags) s where lower(s) = any (q.words))
    )::real as rank
  from public.portfolio_items p, q
  where p.workspace_id = match_projects.workspace_id and p.status = 'ready'
  order by rank desc, p.position
  limit least(greatest(max_results, 1), 40);
$$;
revoke all on function public.match_projects(uuid, text[], int) from public, anon;
grant execute on function public.match_projects(uuid, text[], int) to authenticated, service_role;
