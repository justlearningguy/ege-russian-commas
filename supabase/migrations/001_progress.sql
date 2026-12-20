-- Run once in the Supabase SQL Editor. Safe to run again.
begin;
create schema if not exists rusege;
revoke all on schema rusege from public, anon;
grant usage on schema rusege to authenticated;

create table if not exists rusege.progress (
  owner uuid primary key references auth.users(id) on delete cascade,
  rev bigint not null default 0,
  total integer not null default 0 check (total >= 0),
  saved jsonb not null default '[]' check (jsonb_typeof(saved) = 'array'),
  skips jsonb not null default '[]' check (jsonb_typeof(skips) = 'array' and jsonb_array_length(skips) <= 12),
  updated_at timestamptz not null default now()
);
create table if not exists rusege.blocks (
  owner uuid references rusege.progress(owner) on delete cascade,
  part integer not null check (part >= 0),
  rev bigint not null,
  payload bytea not null check (octet_length(payload) between 1 and 262144),
  primary key (owner, part)
);
alter table rusege.progress enable row level security;
alter table rusege.blocks enable row level security;
revoke all on rusege.progress, rusege.blocks from public, anon, authenticated;
grant select, insert, update on rusege.progress, rusege.blocks to authenticated;
drop policy if exists own_progress on rusege.progress;
create policy own_progress on rusege.progress for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists own_blocks on rusege.blocks;
create policy own_blocks on rusege.blocks for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- A single snapshot returns the current metadata and only blocks changed since p_since.
create or replace function public.rusege_pull(p_user uuid, p_since bigint)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or p_user is distinct from auth.uid() then
    raise insufficient_privilege;
  end if;
  select case when h.rev = p_since then jsonb_build_object('rev', h.rev)
    else jsonb_build_object('rev', h.rev, 'total', h.total, 'saved', h.saved, 'skips', h.skips,
      'blocks', coalesce((select jsonb_agg(jsonb_build_array(b.part, encode(b.payload,'base64')) order by b.part)
        from rusege.blocks b where b.owner = h.owner and (b.rev > p_since or h.rev < p_since)), '[]'::jsonb))
    end into result from rusege.progress h where h.owner = p_user;
  return coalesce(result, '{"rev":0,"total":0,"saved":[],"skips":[],"blocks":[]}'::jsonb);
end $$;

-- Serialize competing writers. A stale device must pull and merge before retrying.
create or replace function public.rusege_push(p_user uuid, p_expected bigint, p_total integer,
    p_saved jsonb, p_skips jsonb, p_start integer, p_blocks jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare h rusege.progress%rowtype;
begin
  if auth.uid() is null or p_user is distinct from auth.uid() then
    raise insufficient_privilege;
  end if;
  insert into rusege.progress(owner) values (p_user) on conflict do nothing;
  select * into strict h from rusege.progress where owner = p_user for update;
  if h.rev is distinct from p_expected then return -1; end if;
  if p_total < h.total or p_start is null or p_start < 0 or p_blocks is null
    or p_start > (case when p_total > h.total then h.total / 128 else (h.total+127)/128 end)
    or p_start + jsonb_array_length(p_blocks) <> (p_total+127)/128 then
    raise exception 'Invalid progress block range';
  end if;
  insert into rusege.blocks(owner,part,rev,payload)
    select p_user, p_start + n - 1, h.rev+1, decode(item,'base64')
    from jsonb_array_elements_text(p_blocks) with ordinality as rows(item,n)
    on conflict (owner,part) do update set payload = excluded.payload, rev = excluded.rev;
  update rusege.progress set rev=h.rev+1, total=p_total, saved=p_saved, skips=p_skips, updated_at=now()
    where owner = p_user;
  return h.rev+1;
end $$;
revoke all on function public.rusege_pull(uuid,bigint), public.rusege_push(uuid,bigint,integer,jsonb,jsonb,integer,jsonb) from public, anon;
grant execute on function public.rusege_pull(uuid,bigint), public.rusege_push(uuid,bigint,integer,jsonb,jsonb,integer,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
