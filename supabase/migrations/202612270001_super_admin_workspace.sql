begin;

create schema if not exists yk_private;
revoke all on schema yk_private from public, anon, authenticated;
grant usage on schema yk_private to authenticated;

create table public.yk_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[a-z0-9_]{3,30}$'),
  approved boolean not null default false,
  role text not null default 'normal' check (role in ('normal', 'super_admin')),
  is_owner boolean not null default false check (not is_owner or (role = 'super_admin' and approved))
);

create table public.yk_workspace (
  id integer primary key default 1 check (id = 1),
  revision bigint not null default 0,
  updated_at timestamptz not null default now(),
  data jsonb not null check (
    jsonb_typeof(data) = 'object'
    and coalesce(jsonb_typeof(data -> 'projects') = 'array', false)
    and coalesce(jsonb_typeof(data -> 'materials') = 'array', false)
  )
);
insert into public.yk_workspace (data) values ('{"projects":[],"materials":[]}');

-- New accounts start pending. The project owner provisions the first admin
-- through the Supabase SQL Editor before opening the site to other users.
create function yk_private.register_staff()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email !~ '^[a-z0-9_]{3,30}@users\.yk-associates\.invalid$' then
    raise exception 'Invalid account identifier';
  end if;
  insert into public.yk_staff (user_id, username)
  values (new.id, split_part(new.email, '@', 1));
  return new;
end;
$$;

revoke execute on function yk_private.register_staff() from public, anon, authenticated;
create trigger yk_register_staff
after insert on auth.users
for each row execute function yk_private.register_staff();

create function yk_private.is_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.yk_staff where user_id = (select auth.uid()) and approved and role = 'super_admin');
$$;

create function yk_private.is_approved()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.yk_staff where user_id = (select auth.uid()) and approved);
$$;

revoke execute on function yk_private.is_super_admin(), yk_private.is_approved() from public, anon;
grant execute on function yk_private.is_super_admin(), yk_private.is_approved() to authenticated;

alter table public.yk_staff enable row level security;
alter table public.yk_workspace enable row level security;

revoke all on public.yk_staff, public.yk_workspace from public, anon, authenticated;
grant select on public.yk_staff, public.yk_workspace to authenticated;
grant update (role, approved) on public.yk_staff to authenticated;
grant update (data) on public.yk_workspace to authenticated;

create policy "Read own profile or staff directory"
on public.yk_staff for select to authenticated
using (user_id = (select auth.uid()) or (select yk_private.is_super_admin()));

create policy "Super admins can set other staff roles"
on public.yk_staff for update to authenticated
using ((select yk_private.is_super_admin()) and user_id <> (select auth.uid()) and not is_owner)
with check ((select yk_private.is_super_admin()) and user_id <> (select auth.uid()) and not is_owner);

create policy "Read workspace according to access"
on public.yk_workspace for select to authenticated
using ((select yk_private.is_approved()));

create policy "Write workspace according to access"
on public.yk_workspace for update to authenticated
using ((select yk_private.is_approved()))
with check ((select yk_private.is_approved()));

create function yk_private.increment_workspace_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function yk_private.increment_workspace_revision() from public, anon, authenticated;
create trigger yk_workspace_revision
before update on public.yk_workspace
for each row execute function yk_private.increment_workspace_revision();

commit;
