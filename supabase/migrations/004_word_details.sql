-- Existing rows retain their IDs, owner policies and schedules.
alter table public.drill_schedule add column if not exists details jsonb
  check (details is null or (jsonb_typeof(details)='object' and octet_length(details::text)<=2048));

create or replace function public.sync_drills(p_user uuid,p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from p_user then
    raise exception 'Session changed';
  end if;
  insert into public.drill_schedule as d(owner_id,item,level,due,stamp,details)
  select p_user,r.item,r.level,r.due,r.stamp,r.details from jsonb_to_recordset(p_rows)
    as r(item text,level smallint,due integer,stamp bigint,details jsonb) order by r.item
  on conflict(owner_id,item) do update
    set level=excluded.level,due=excluded.due,stamp=excluded.stamp,details=case when excluded.due=0 then null else coalesce(excluded.details,d.details) end
    where excluded.stamp>d.stamp;
  return (select coalesce(jsonb_agg(jsonb_build_array(item,level,due,stamp,details)),'[]'::jsonb)
    from public.drill_schedule where owner_id=p_user);
end;
$$;
revoke all on function public.sync_drills(uuid,jsonb) from public, anon;
grant execute on function public.sync_drills(uuid,jsonb) to authenticated;
