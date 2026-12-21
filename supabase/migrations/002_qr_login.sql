-- Ephemeral pairing requests. Only the backend can read or change them.
create table if not exists public.rusege_qr_login (
  code text primary key check (code ~ '^[0-9A-F]{16}$'),
  proof text not null unique check (proof ~ '^[0-9a-f]{64}$'),
  bucket text not null,
  expires_at timestamptz not null default (clock_timestamp() + interval '2 minutes'),
  approved_by uuid references auth.users(id) on delete cascade
);
alter table public.rusege_qr_login enable row level security;
revoke all on public.rusege_qr_login from public, anon, authenticated;
grant select, insert, update, delete on public.rusege_qr_login to service_role;
create index if not exists rusege_qr_expiry on public.rusege_qr_login(expires_at);

create or replace function public.rusege_qr_start(p_code text,p_proof text,p_bucket text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_bucket, 12));
  delete from public.rusege_qr_login where expires_at <= clock_timestamp();
  if (select count(*) from public.rusege_qr_login where bucket=p_bucket) >= 30 then
    return false;
  end if;
  insert into public.rusege_qr_login(code,proof,bucket) values (p_code,p_proof,p_bucket);
  return true;
end;
$$;
revoke all on function public.rusege_qr_start(text,text,text) from public, anon, authenticated;
grant execute on function public.rusege_qr_start(text,text,text) to service_role;
