-- 20270102150000_booking_opponents.sql
--
-- Who a booking is against: the answer to "Who are you playing?" on New
-- Booking, kept so Suggested Battles can name them once the game is past.
--
-- Separate from booking_shares, which only holds people with an account and is
-- seen by both sides. This is the booker's own note and may be a plain name, so
-- it is theirs alone: the venue can read the booking but never this.
--
-- Additive: one new table, nothing existing changes.
-- Idempotent: safe to re-run.

create table if not exists public.booking_opponents (
  booking_id  uuid not null references public.bookings (id)  on delete cascade,
  opponent_id uuid not null references public.opponents (id) on delete cascade,
  primary key (booking_id, opponent_id)
);
create index if not exists booking_opponents_opponent_idx on public.booking_opponents (opponent_id);

alter table public.booking_opponents enable row level security;

-- Keyed on owning the OPPONENT for reads, so a venue admin, who may read the
-- booking itself, still sees nothing here. Writing needs both to be yours.
drop policy if exists "booking_opponents_own" on public.booking_opponents;
create policy "booking_opponents_own" on public.booking_opponents
  for all to authenticated
  using (exists (select 1 from public.opponents o where o.id = opponent_id and o.user_id = auth.uid()))
  with check (
        exists (select 1 from public.opponents o where o.id = opponent_id and o.user_id = auth.uid())
    and exists (select 1 from public.bookings  b where b.id = booking_id  and b.user_id = auth.uid())
  );

revoke all on public.booking_opponents from anon;
grant select, insert, delete on public.booking_opponents to authenticated;
