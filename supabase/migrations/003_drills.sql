-- Independent schedules for pronouns and short drills. No exam attempts here.
create table if not exists public.drill_schedule (
  owner_id uuid not null references auth.users(id) on delete cascade,
  item text not null check (length(item) between 1 and 512),
  level smallint not null check (level between -1 and 5),
  due integer not null check (due between 0 and 1000000),
  stamp bigint not null check (stamp >= 0),
  primary key (owner_id,item)
);
alter table public.drill_schedule enable row level security;
revoke all on public.drill_schedule from public, anon, authenticated;
grant select,insert,update on public.drill_schedule to authenticated;
drop policy if exists own_schedule on public.drill_schedule;
create policy own_schedule on public.drill_schedule for all to authenticated
  using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);

create or replace function public.sync_drills(p_user uuid,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from p_user then
    raise exception 'Session changed';
  end if;
  insert into public.drill_schedule as d(owner_id,item,level,due,stamp)
  select p_user,r.item,r.level,r.due,r.stamp from jsonb_to_recordset(p_rows)
    as r(item text,level smallint,due integer,stamp bigint) order by r.item
  on conflict(owner_id,item) do update
    set level=excluded.level,due=excluded.due,stamp=excluded.stamp
    where excluded.stamp>d.stamp;
  return (select coalesce(jsonb_agg(jsonb_build_array(item,level,due,stamp)),'[]'::jsonb)
    from public.drill_schedule where owner_id=p_user);
end;
$$;
revoke all on function public.sync_drills(uuid,jsonb) from public, anon;
grant execute on function public.sync_drills(uuid,jsonb) to authenticated;
