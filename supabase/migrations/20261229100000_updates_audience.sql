-- News & Updates: who an update is for.
--
-- 'everyone'        every signed-in user of the apps it names (as before)
-- 'location_admins' only people who are an admin of a store, club or space
--
-- Enforced in the read policy, not just the client, so builds that have never
-- heard of the column hide it correctly too. Platform admins still see every
-- update through updates_admin_all.

alter table public.updates
    add column if not exists audience text not null default 'everyone';

alter table public.updates drop constraint if exists updates_audience_check;
alter table public.updates
    add constraint updates_audience_check
    check (audience in ('everyone', 'location_admins'));

create or replace function public.runs_a_location()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
    select exists (
        select 1 from public.locations l
        where l.admins @> array[auth.uid()]
    );
$$;

revoke all on function public.runs_a_location() from public, anon;
grant execute on function public.runs_a_location() to authenticated;

alter policy updates_select_published on public.updates
    using (
        published = true
        and (audience = 'everyone' or (select public.runs_a_location()))
    );
