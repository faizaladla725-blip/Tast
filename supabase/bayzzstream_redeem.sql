-- BAYZZSTREAM show redeem tokens
-- Already applied to Supabase project: jkt48-hub (ysjfczxnyvqhoebxuryc)
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table if not exists public.show_access_tokens (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  note text,
  created_by uuid references auth.users(id),
  redeemed_by uuid references auth.users(id),
  redeemed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.show_access_grants (
  user_id uuid not null references auth.users(id) on delete cascade,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  token_id uuid references public.show_access_tokens(id),
  granted_at timestamptz not null default now(),
  primary key (user_id, schedule_id)
);
alter table public.show_access_tokens enable row level security;
alter table public.show_access_grants enable row level security;

drop policy if exists "show access token admin manage" on public.show_access_tokens;
create policy "show access token admin manage" on public.show_access_tokens
for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "show access grants owner read" on public.show_access_grants;
create policy "show access grants owner read" on public.show_access_grants
for select to authenticated using ((select auth.uid()) = user_id or public.is_admin());

grant select, insert, update, delete on public.show_access_tokens to authenticated;
revoke all on public.show_access_tokens from anon;
grant select on public.show_access_grants to authenticated;
revoke insert, update, delete on public.show_access_grants from anon, authenticated;

create or replace function private.consume_show_token(p_code text, p_schedule_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_token_id uuid;
begin
  if v_user is null then return jsonb_build_object('success', false, 'message', 'Login terlebih dahulu.'); end if;
  if p_code is null or length(trim(p_code)) < 6 or p_schedule_id is null then
    return jsonb_build_object('success', false, 'message', 'Kode atau show tidak valid.');
  end if;
  if exists (select 1 from public.show_access_grants g where g.user_id=v_user and g.schedule_id=p_schedule_id) then
    return jsonb_build_object('success', true, 'message', 'Akses show sudah aktif.');
  end if;
  select t.id into v_token_id from public.show_access_tokens t
  where t.code_hash=encode(extensions.digest(upper(trim(p_code)),'sha256'),'hex')
    and t.schedule_id=p_schedule_id and t.redeemed_at is null
    and (t.expires_at is null or t.expires_at>now()) for update;
  if v_token_id is null then return jsonb_build_object('success',false,'message','Token salah, kedaluwarsa, atau sudah digunakan.'); end if;
  update public.show_access_tokens set redeemed_by=v_user,redeemed_at=now()
  where id=v_token_id and redeemed_at is null;
  if not found then return jsonb_build_object('success',false,'message','Token sudah digunakan.'); end if;
  insert into public.show_access_grants(user_id,schedule_id,token_id)
  values(v_user,p_schedule_id,v_token_id) on conflict(user_id,schedule_id) do nothing;
  return jsonb_build_object('success',true,'message','Token berhasil digunakan. Show terbuka.');
end;
$$;
revoke all on function private.consume_show_token(text,uuid) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.consume_show_token(text,uuid) to authenticated;

create or replace function public.redeem_show_token(p_code text,p_schedule_id uuid)
returns jsonb language sql security invoker set search_path=''
as $$ select private.consume_show_token(p_code,p_schedule_id); $$;
revoke all on function public.redeem_show_token(text,uuid) from public,anon;
grant execute on function public.redeem_show_token(text,uuid) to authenticated;


-- Public replay catalog exposes only title/date/poster metadata, never stream URLs.
create or replace function private.public_replay_catalog()
returns jsonb language sql stable security definer set search_path=''
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object(
      'schedule_id', s.id,
      'title', s.title,
      'starts_at', s.starts_at,
      'designs', s.designs
    ) order by s.starts_at desc),
    '[]'::jsonb
  )
  from public.show_replays r
  join public.schedules s on s.id=r.schedule_id
  where r.is_open=true;
$$;
revoke all on function private.public_replay_catalog() from public;
grant usage on schema private to anon, authenticated;
grant execute on function private.public_replay_catalog() to anon, authenticated;

create or replace function public.replay_catalog()
returns jsonb language sql stable security invoker set search_path=''
as $$ select private.public_replay_catalog(); $$;
revoke all on function public.replay_catalog() from public;
grant execute on function public.replay_catalog() to anon, authenticated;
