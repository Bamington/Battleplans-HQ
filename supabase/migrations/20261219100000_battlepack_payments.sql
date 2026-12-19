-- 20261219100000_battlepack_payments.sql
--
-- Charging for entry, phase one: the database half. Nothing here talks to
-- Stripe; the Edge Functions that do come next and call what is marked
-- "service role only". See apps/battlepack/docs/payments-plan.md.
--
-- AN ORDER IS NOT A PARTICIPANT. `battlepack_orders` records the money and
-- `battlepack_participants` still records who is going. The participant row is
-- written only once payment is confirmed, so pairings, scoring, teams and the
-- board go on reading the roster without learning about money. A pending order
-- holds a place; the counts that decide whether an event is full add those in.
--
-- NOTHING CHANGES UNTIL IT IS SWITCHED ON. Every event starts 'free' and every
-- location starts with payments off, so the deployed build reads and writes
-- exactly as before. Additive: no column is dropped or renamed.

-- ── Where payments are allowed ──────────────────────────────────────────────
--
-- MAY take payments. Whether it CAN is payment_accounts. Only platform admins
-- update a store's or club's row, so the one hole is a 'space', whose owner may
-- edit its row directly; the check closes it, and a space sells nothing anyway.

alter table public.locations
  add column if not exists payments_enabled boolean not null default false;

alter table public.locations drop constraint if exists locations_payments_not_a_space;
alter table public.locations add constraint locations_payments_not_a_space
  check (not payments_enabled or kind <> 'space');

comment on column public.locations.payments_enabled is
  'This store or club may charge for entry through BattlePack. Set by a platform admin. Having a working Stripe account is separate: see payment_accounts.';

-- ── Whose Stripe account ────────────────────────────────────────────────────

create table if not exists public.payment_accounts (
  location_id       uuid primary key references public.locations (id) on delete restrict,
  stripe_account_id text not null unique,
  -- False for an is_test location, always. One database serves production and
  -- every preview, so the location decides the mode, never the deployment.
  livemode          boolean not null,
  currency          text not null,
  charges_enabled   boolean not null default false,
  details_submitted boolean not null default false,
  connected_by      uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint payment_accounts_currency_check check (currency ~ '^[a-z]{3}$')
);

alter table public.payment_accounts enable row level security;
revoke all on public.payment_accounts from public, anon, authenticated;
grant select on public.payment_accounts to authenticated;
grant all on public.payment_accounts to service_role;

drop policy if exists "Location admins see their payment account" on public.payment_accounts;
create policy "Location admins see their payment account"
  on public.payment_accounts for select to authenticated
  using (public.administers_location(location_id) or public.is_platform_admin());

-- ── How an event is paid for ────────────────────────────────────────────────
--
--   free    as before.
--   native  checkout through the host's account. The place follows the payment.
--   link    the organiser's own payment page. The place is given on sign-up,
--           and we never see the money.
--
-- Half-set is allowed, because the editor saves a field at a time. Taking money
-- is what insists on a complete answer.

alter table public.battlepacks
  add column if not exists payment_mode      text not null default 'free',
  add column if not exists entry_price_cents integer,
  add column if not exists entry_currency    text,
  add column if not exists payment_url       text;

alter table public.battlepacks drop constraint if exists battlepacks_payment_mode_check;
alter table public.battlepacks add constraint battlepacks_payment_mode_check
  check (payment_mode in ('free', 'native', 'link'));

alter table public.battlepacks drop constraint if exists battlepacks_entry_price_check;
alter table public.battlepacks add constraint battlepacks_entry_price_check
  check (entry_price_cents between 100 and 200000);

-- Two-decimal currencies only, so "cents" is always true.
alter table public.battlepacks drop constraint if exists battlepacks_entry_currency_check;
alter table public.battlepacks add constraint battlepacks_entry_currency_check
  check (entry_currency in ('aud', 'nzd', 'gbp', 'eur', 'usd', 'cad'));

alter table public.battlepacks drop constraint if exists battlepacks_payment_url_check;
alter table public.battlepacks add constraint battlepacks_payment_url_check
  check (payment_url ~* '^https://' and char_length(payment_url) <= 2000);

-- ── Orders ──────────────────────────────────────────────────────────────────
--
-- Outlive the event and the player: no cascade from either. `user_id` is the
-- participant key, so it may be a walk-in's id on an order marked paid by hand.

create table if not exists public.battlepack_orders (
  id                  uuid primary key default gen_random_uuid(),
  pack_id             uuid references public.battlepacks (id) on delete set null,
  pack_name           text not null,
  user_id             uuid not null,
  location_id         uuid references public.locations (id) on delete set null,
  source              text not null,
  status              text not null default 'pending',
  amount_cents        integer,
  currency            text,
  refunded_cents      integer not null default 0,
  dispute_status      text,
  faction_id          uuid references public.game_factions (id) on delete set null,
  team_id             uuid references public.battlepack_teams (id) on delete set null,
  livemode            boolean not null default false,
  stripe_account_id   text,
  checkout_session_id text unique,
  payment_intent_id   text unique,
  session_expires_at  timestamptz,
  marked_by           uuid,
  created_at          timestamptz not null default now(),
  paid_at             timestamptz,
  refunded_at         timestamptz,
  -- We hold money we could give no place for. Stays true until a refund is
  -- recorded, so a crash in between is picked up by the next retry or sweep.
  needs_refund        boolean not null default false,
  -- When the confirmation went out, so a repeated event does not send another.
  emailed_at          timestamptz,
  constraint battlepack_orders_source_check  check (source in ('stripe', 'manual')),
  constraint battlepack_orders_status_check  check (status in ('pending', 'paid', 'refunded', 'expired', 'voided')),
  constraint battlepack_orders_dispute_check check (dispute_status in ('open', 'won', 'lost')),
  constraint battlepack_orders_refund_check  check (refunded_cents >= 0 and refunded_cents <= coalesce(amount_cents, 0)),
  constraint battlepack_orders_stripe_check  check (
    source <> 'stripe'
    or (amount_cents is not null and amount_cents > 0 and currency is not null and stripe_account_id is not null)
  ),
  constraint battlepack_orders_manual_check  check (source <> 'manual' or status in ('paid', 'voided'))
);

-- One live order per person per event: the guard against paying twice.
create unique index if not exists battlepack_orders_one_live
  on public.battlepack_orders (pack_id, user_id) where status in ('pending', 'paid');
create index if not exists battlepack_orders_user on public.battlepack_orders (user_id);
create index if not exists battlepack_orders_pending
  on public.battlepack_orders (created_at) where status = 'pending' or needs_refund;

alter table public.battlepack_orders enable row level security;
revoke all on public.battlepack_orders from public, anon, authenticated;
grant select on public.battlepack_orders to authenticated;
grant all on public.battlepack_orders to service_role;

-- No write policy, and no write grant either.
drop policy if exists "Players, pack editors and the seller read orders" on public.battlepack_orders;
create policy "Players, pack editors and the seller read orders"
  on public.battlepack_orders for select to authenticated
  using (
    user_id = auth.uid()
    or public.can_edit_battlepack(pack_id)
    or public.administers_location(location_id)
  );

-- ── Stripe's events, once each ──────────────────────────────────────────────
--
-- `processed_at`, not mere presence, is what makes a repeat skippable: a
-- handler that died halfway must run again.

create table if not exists public.payment_events (
  id                text primary key,
  type              text not null,
  stripe_account_id text,
  livemode          boolean not null,
  received_at       timestamptz not null default now(),
  processed_at      timestamptz
);

alter table public.payment_events enable row level security;
revoke all on public.payment_events from public, anon, authenticated;
grant all on public.payment_events to service_role;

-- ── Small questions the rest asks ───────────────────────────────────────────

-- Places held by people at the checkout. Somebody already going who is paying
-- late has a place, and is not counted twice.
create or replace function public.battlepack_held_places(p_pack uuid, p_except uuid default null)
returns integer
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select count(*)::integer
  from public.battlepack_orders o
  where o.pack_id = p_pack and o.status = 'pending'
    and o.user_id is distinct from p_except
    and not exists (
      select 1 from public.battlepack_participants pt
      where pt.pack_id = o.pack_id and pt.user_id = o.user_id
        and not pt.waitlisted and pt.dropped_at is null
    );
$$;
revoke all on function public.battlepack_held_places(uuid, uuid) from public, anon, authenticated;

-- The account an event would be paid into right now, or no row.
create or replace function public.battlepack_seller_account(p_pack uuid)
returns setof public.payment_accounts
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select a.*
  from public.battlepacks p
  join public.locations l        on l.id = coalesce(p.host_location_id, p.location_id)
  join public.payment_accounts a on a.location_id = l.id
  where p.id = p_pack
    and l.payments_enabled and a.charges_enabled
    and a.livemode = not l.is_test;
$$;
revoke all on function public.battlepack_seller_account(uuid) from public, anon, authenticated;

-- Did this person pay through us? Used by the delete policy. Says yes, the
-- answer that deletes nothing, to anyone with no business asking.
create or replace function public.battlepack_paid_through_us(p_pack uuid, p_user uuid)
returns boolean
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select case
    when p_user is distinct from auth.uid() and not public.can_edit_battlepack(p_pack) then true
    else exists (
      select 1 from public.battlepack_orders o
      where o.pack_id = p_pack and o.user_id = p_user
        and o.source = 'stripe' and o.status = 'paid'
    )
  end;
$$;
revoke all on function public.battlepack_paid_through_us(uuid, uuid) from public, anon;
grant execute on function public.battlepack_paid_through_us(uuid, uuid) to authenticated;

-- What the editor needs to draw the payment choice.
create or replace function public.battlepack_payment_setup(p_pack uuid)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select jsonb_build_object(
    'seller_id',   l.id,
    'seller_name', l.name,
    'enabled',     coalesce(l.payments_enabled, false),
    'connected',   a.location_id is not null,
    'ready',       exists (select 1 from public.battlepack_seller_account(p.id)),
    'currency',    a.currency,
    'can_connect', coalesce(public.administers_location(l.id), false)
  )
  from public.battlepacks p
  left join public.locations l        on l.id = coalesce(p.host_location_id, p.location_id)
  left join public.payment_accounts a on a.location_id = l.id
  where p.id = p_pack and public.can_edit_battlepack(p.id);
$$;
revoke all on function public.battlepack_payment_setup(uuid) from public, anon;
grant execute on function public.battlepack_payment_setup(uuid) to authenticated;

-- ── Guards on the event ─────────────────────────────────────────────────────
--
-- Two things a pack editor could otherwise do: take money in the name of a club
-- they merely named as host, and move the host after people have paid. An event
-- admin named on one pack may set its price or use a link; choosing to sell as
-- the club belongs to the club's own admins and organisers.

create or replace function public.battlepacks_guard_payment()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  seller uuid := coalesce(new.host_location_id, new.location_id);
  moved  boolean := false;
  starts boolean := tg_op = 'INSERT';
begin
  if tg_op = 'UPDATE' then
    moved  := seller is distinct from coalesce(old.host_location_id, old.location_id);
    starts := old.payment_mode <> 'native';
    if moved and exists (
      select 1 from public.battlepack_orders o
      where o.pack_id = new.id and o.source = 'stripe' and o.status in ('pending', 'paid')
    ) then
      raise exception 'This event has taken payments, so who runs it can''t change. Refund them first.'
        using errcode = '23514';
    end if;
  end if;

  if new.payment_mode = 'native' and (starts or moved) then
    if seller is null then
      raise exception 'Only an event run by a store or club can take payment through BattlePack. You can use your own payment link instead.'
        using errcode = '23514';
    end if;
    if not exists (select 1 from public.locations l where l.id = seller and l.payments_enabled) then
      raise exception 'Payments aren''t switched on for this store or club. You can use your own payment link instead.'
        using errcode = '23514';
    end if;
    if auth.uid() is not null
       and not (public.administers_location(seller) or public.is_location_organiser(seller) or public.is_platform_admin()) then
      raise exception 'Only this store or club''s own admins and organisers can take payment for it.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.battlepacks_guard_payment() from public, anon, authenticated;

drop trigger if exists battlepacks_guard_payment on public.battlepacks;
create trigger battlepacks_guard_payment
  before insert or update of payment_mode, host_location_id, location_id on public.battlepacks
  for each row execute function public.battlepacks_guard_payment();

-- An event people have paid for cannot vanish before it has happened. Once it
-- is over it can; the orders stay, with the event's name on them.
create or replace function public.battlepacks_guard_paid_delete()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (
    select 1 from public.battlepack_orders o
    where o.pack_id = old.id and o.source = 'stripe'
      and (o.status = 'pending'
           or (o.status = 'paid'
               and coalesce(old.ends_on, old.starts_on, 'infinity'::date) >= current_date))
  ) then
    raise exception 'People have paid for this event. Refund them before deleting it.'
      using errcode = '23514';
  end if;
  return old;
end;
$$;
revoke all on function public.battlepacks_guard_paid_delete() from public, anon, authenticated;

drop trigger if exists battlepacks_guard_paid_delete on public.battlepacks;
create trigger battlepacks_guard_paid_delete
  before delete on public.battlepacks
  for each row execute function public.battlepacks_guard_paid_delete();

-- ── Guards on the roster ────────────────────────────────────────────────────
--
-- In the POLICY, not a trigger, so cascades and the account-deletion cleanup
-- still work. It covers the organiser too: removing somebody who has paid goes
-- through battlepack_remove_paid, which cannot be done by accident.

drop policy if exists "Leave, or be removed by a pack editor" on public.battlepack_participants;
create policy "Leave, or be removed by a pack editor"
  on public.battlepack_participants for delete to authenticated
  using (
    (user_id = auth.uid() or public.can_edit_battlepack(pack_id))
    and not public.battlepack_paid_through_us(pack_id, user_id)
  );

create or replace function public.battlepack_remove_paid(p_pack uuid, p_user uuid)
returns void
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(p_pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  delete from public.battlepack_participants pt where pt.pack_id = p_pack and pt.user_id = p_user;
end;
$$;
comment on function public.battlepack_remove_paid(uuid, uuid) is
  'Takes somebody off the roster WITHOUT refunding them. Their order stays paid. The caller has asked first.';
revoke all on function public.battlepack_remove_paid(uuid, uuid) from public, anon;
grant execute on function public.battlepack_remove_paid(uuid, uuid) to authenticated;

create or replace function public.battlepack_participants_guard_paid()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (
    select 1 from public.battlepack_orders o
    where o.pack_id = new.pack_id and o.user_id = new.user_id
      and o.source = 'stripe' and o.status = 'paid'
  ) then
    raise exception 'They have paid for their place, so they can''t be moved to the waitlist. Refund them first.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.battlepack_participants_guard_paid() from public, anon, authenticated;

drop trigger if exists battlepack_participants_guard_paid on public.battlepack_participants;
create trigger battlepack_participants_guard_paid
  before update of waitlisted on public.battlepack_participants
  for each row when (new.waitlisted and not old.waitlisted)
  execute function public.battlepack_participants_guard_paid();

-- ── Paid in person ──────────────────────────────────────────────────────────

create or replace function public.battlepack_mark_paid(p_pack uuid, p_user uuid, p_paid boolean)
returns void
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  p public.battlepacks%rowtype;
  o public.battlepack_orders%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(p_pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;
  select * into p from public.battlepacks b where b.id = p_pack for update;

  select * into o from public.battlepack_orders x
  where x.pack_id = p_pack and x.user_id = p_user and x.status in ('pending', 'paid')
  for update;

  if o.source = 'stripe' then
    if o.status = 'pending' then
      raise exception 'They are paying online right now. Try again in half an hour.' using errcode = '23514';
    end if;
    raise exception 'They paid online, so this can only change with a refund.' using errcode = '23514';
  end if;

  if not p_paid then
    update public.battlepack_orders x set status = 'voided' where x.id = o.id;
    return;
  end if;
  if o.id is not null then
    return;
  end if;
  if not exists (select 1 from public.battlepack_participants pt where pt.pack_id = p_pack and pt.user_id = p_user) then
    raise exception 'That person is not on the roster.' using errcode = '23503';
  end if;

  insert into public.battlepack_orders
    (pack_id, pack_name, user_id, location_id, source, status, amount_cents, currency, marked_by, paid_at)
  values
    (p_pack, p.name, p_user, coalesce(p.host_location_id, p.location_id), 'manual', 'paid',
     p.entry_price_cents, p.entry_currency, auth.uid(), now());
end;
$$;
revoke all on function public.battlepack_mark_paid(uuid, uuid, boolean) from public, anon;
grant execute on function public.battlepack_mark_paid(uuid, uuid, boolean) to authenticated;

-- ── Checkout: service role only from here ───────────────────────────────────
--
-- A browser that could call these could hold every place in an event, or mark
-- itself paid. The Edge Function checks who is asking and passes them in.
--
-- The event row is always locked before the order, as battlepack_join does, so
-- two people after the last place queue rather than collide.

create or replace function public.battlepack_begin_order(
  p_lookup text, p_user uuid, p_faction uuid default null, p_team uuid default null
)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  p       public.battlepacks%rowtype;
  a       public.payment_accounts%rowtype;
  o       public.battlepack_orders%rowtype;
  pt      public.battlepack_participants%rowtype;
  seated  boolean;
  going   integer;
  resumed boolean := true;
begin
  select b.* into p
  from public.battlepack_slugs s
  join public.battlepacks b on b.id = s.pack_id
  where s.slug = lower(trim(p_lookup)) and b.status = 'published'
  for update of b;
  if not found then
    raise exception 'We couldn''t find that event.' using errcode = 'P0002';
  end if;

  if p.registration_mode <> 'battlepack' or p.payment_mode <> 'native' then
    raise exception 'This event does not take payment on BattlePack.' using errcode = '42501';
  end if;
  -- A day's grace: we know the event's date but not its timezone.
  if coalesce(p.ends_on, p.starts_on) < current_date - 1 then
    raise exception 'This event is over.' using errcode = '42501';
  end if;

  select * into a from public.battlepack_seller_account(p.id);
  if a.location_id is null or p.entry_price_cents is null
     or p.entry_currency is distinct from a.currency then
    raise exception 'This event isn''t ready to take payments yet. Please let the organiser know.'
      using errcode = '42501';
  end if;

  select * into pt from public.battlepack_participants x
  where x.pack_id = p.id and x.user_id = p_user;
  if pt.dropped_at is not null then
    raise exception 'You dropped out of this event. Ask the organiser to put you back in.' using errcode = '42501';
  end if;
  seated := pt.user_id is not null and not pt.waitlisted;

  select * into o from public.battlepack_orders x
  where x.pack_id = p.id and x.user_id = p_user and x.status in ('pending', 'paid')
  for update;
  if o.status = 'paid' then
    if seated then
      raise exception 'You have already paid for this event.' using errcode = '23505';
    end if;
    raise exception 'You have already paid for this event. Ask the organiser to put you back in.' using errcode = '23505';
  end if;

  -- Somebody already going made their choices when they signed up.
  if seated then
    p_faction := null;
    p_team := null;
  else
    if (p_faction is not null or p_team is not null) and p.signup_locked then
      raise exception 'The organiser has locked choices for this event; you can still sign up and they will place you.'
        using errcode = '42501';
    end if;
    if o.id is null and p.player_cap is not null then
      select count(*) into going from public.battlepack_participants x
      where x.pack_id = p.id and not x.waitlisted and x.dropped_at is null;
      if going + public.battlepack_held_places(p.id, p_user) >= p.player_cap then
        raise exception 'This event is full.' using errcode = '42501';
      end if;
    end if;
    perform public.battlepack_check_choice(p.id, p_user, p_faction, p_team, true);
  end if;

  if o.id is null then
    resumed := false;
    insert into public.battlepack_orders
      (pack_id, pack_name, user_id, location_id, source, amount_cents, currency,
       faction_id, team_id, livemode, stripe_account_id)
    values
      (p.id, p.name, p_user, a.location_id, 'stripe', p.entry_price_cents, p.entry_currency,
       p_faction, p_team, a.livemode, a.stripe_account_id)
    returning * into o;
  else
    -- Back for another go: the same order and price, with their latest choices.
    update public.battlepack_orders x set faction_id = p_faction, team_id = p_team
    where x.id = o.id returning * into o;
  end if;

  return jsonb_build_object(
    'order_id', o.id, 'pack_id', p.id, 'pack_name', o.pack_name, 'slug', p.slug,
    'amount_cents', o.amount_cents, 'currency', o.currency, 'livemode', o.livemode,
    'stripe_account_id', o.stripe_account_id,
    'checkout_session_id', o.checkout_session_id, 'resumed', resumed
  );
end;
$$;
revoke all on function public.battlepack_begin_order(text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.battlepack_begin_order(text, uuid, uuid, uuid) to service_role;

create or replace function public.battlepack_attach_session(p_order uuid, p_session text, p_expires timestamptz)
returns boolean
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  update public.battlepack_orders o
  set checkout_session_id = p_session, session_expires_at = p_expires
  where o.id = p_order and o.status = 'pending'
    and (o.checkout_session_id is null or o.checkout_session_id = p_session);
  return found;
end;
$$;
revoke all on function public.battlepack_attach_session(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.battlepack_attach_session(uuid, text, timestamptz) to service_role;

-- The payment arrived. Answers:
--   seated      they are on the roster
--   already     this order was dealt with before; do nothing
--   unseatable  we have the money and no place to give. Refund it.
create or replace function public.battlepack_complete_order(
  p_order uuid, p_session text, p_intent text, p_account text,
  p_amount integer, p_currency text, p_livemode boolean
)
returns text
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  o         public.battlepack_orders%rowtype;
  p         public.battlepacks%rowtype;
  pt        public.battlepack_participants%rowtype;
  late      boolean;
  going     integer;
  team_cap  integer;
  team_full integer;
  side      uuid;
begin
  select * into o from public.battlepack_orders x where x.id = p_order;
  if not found then
    raise exception 'No such order.' using errcode = 'P0002';
  end if;
  select * into p from public.battlepacks b where b.id = o.pack_id for update;
  select * into o from public.battlepack_orders x where x.id = p_order for update;

  if o.source <> 'stripe'
     or o.stripe_account_id is distinct from p_account
     or o.amount_cents is distinct from p_amount
     or o.currency is distinct from lower(p_currency)
     or o.livemode is distinct from p_livemode
     or (o.checkout_session_id is not null and o.checkout_session_id is distinct from p_session) then
    raise exception 'That payment does not match the order.' using errcode = '22023';
  end if;
  -- Asked again because the refund never got recorded. Same answer.
  if o.needs_refund then
    return 'unseatable';
  end if;
  if o.status not in ('pending', 'expired') then
    return 'already';
  end if;

  -- Should not happen, since a hold ends only when Stripe says the session has.
  -- If it does, they may since have started or paid another order.
  late := o.status = 'expired';
  if late and exists (
    select 1 from public.battlepack_orders x
    where x.pack_id = o.pack_id and x.user_id = o.user_id and x.status in ('pending', 'paid')
  ) then
    update public.battlepack_orders x
    set checkout_session_id = p_session, payment_intent_id = p_intent, needs_refund = true
    where x.id = o.id;
    return 'unseatable';
  end if;

  update public.battlepack_orders x
  set status = 'paid', paid_at = now(), checkout_session_id = p_session, payment_intent_id = p_intent
  where x.id = o.id;

  if p.id is null or not exists (select 1 from auth.users u where u.id = o.user_id) then
    update public.battlepack_orders x set needs_refund = true where x.id = o.id;
    return 'unseatable';
  end if;

  select * into pt from public.battlepack_participants x
  where x.pack_id = p.id and x.user_id = o.user_id for update;
  if pt.dropped_at is not null then
    update public.battlepack_orders x set needs_refund = true where x.id = o.id;
    return 'unseatable';
  end if;
  if pt.user_id is not null and not pt.waitlisted then
    return 'seated';
  end if;

  if late and p.player_cap is not null then
    select count(*) into going from public.battlepack_participants x
    where x.pack_id = p.id and not x.waitlisted and x.dropped_at is null;
    if going + public.battlepack_held_places(p.id, o.user_id) >= p.player_cap then
      update public.battlepack_orders x set needs_refund = true where x.id = o.id;
      return 'unseatable';
    end if;
  end if;

  -- The organiser may have filled the team meanwhile. The place still stands;
  -- the team is left for them to settle.
  side := o.team_id;
  if side is not null then
    select t.capacity into team_cap from public.battlepack_teams t where t.id = side for update;
    select count(*) into team_full from public.battlepack_participants x
    where x.team_id = side and not x.waitlisted and x.dropped_at is null;
    if team_cap is not null and team_full >= team_cap then
      side := null;
    end if;
  end if;

  insert into public.battlepack_participants (pack_id, user_id, faction_id, team_id)
  values (p.id, o.user_id, o.faction_id, side)
  on conflict (pack_id, user_id) do update
    set waitlisted = false, waitlisted_at = null,
        faction_id = coalesce(excluded.faction_id, battlepack_participants.faction_id),
        team_id    = coalesce(excluded.team_id, battlepack_participants.team_id);
  return 'seated';
end;
$$;
revoke all on function public.battlepack_complete_order(uuid, text, text, text, integer, text, boolean) from public, anon, authenticated;
grant execute on function public.battlepack_complete_order(uuid, text, text, text, integer, text, boolean) to service_role;

-- Call only when Stripe says the session has expired, or none was ever made.
-- Never on our own clock: somebody could be paying as we give the place away.
create or replace function public.battlepack_expire_order(p_order uuid)
returns boolean
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  event_id uuid;
begin
  select o.pack_id into event_id from public.battlepack_orders o where o.id = p_order;
  perform 1 from public.battlepacks b where b.id = event_id for update;
  update public.battlepack_orders o set status = 'expired'
  where o.id = p_order and o.status = 'pending';
  if not found then
    return false;
  end if;
  -- Does nothing on a paid event. Matters if it was made free meanwhile.
  perform public.battlepack_promote_waitlist(event_id);
  return true;
end;
$$;
revoke all on function public.battlepack_expire_order(uuid) from public, anon, authenticated;
grant execute on function public.battlepack_expire_order(uuid) to service_role;

-- `p_refunded` is the total Stripe holds as refunded NOW, read back from
-- Stripe, so events out of order and a refund that later fails both settle.
-- Money only: whether they stay on the roster is the organiser's decision.
create or replace function public.battlepack_record_refund(p_intent text, p_account text, p_refunded integer)
returns text
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  o          public.battlepack_orders%rowtype;
  new_status text;
begin
  select * into o from public.battlepack_orders x
  where x.payment_intent_id = p_intent and x.stripe_account_id = p_account for update;
  if not found then
    return null;
  end if;

  new_status := o.status;
  if p_refunded >= o.amount_cents then
    new_status := 'refunded';
  elsif o.status = 'refunded' and not exists (
    select 1 from public.battlepack_orders x
    where x.pack_id = o.pack_id and x.user_id = o.user_id and x.status in ('pending', 'paid')
  ) then
    new_status := 'paid';
  end if;

  update public.battlepack_orders x
  set refunded_cents = p_refunded,
      status         = new_status,
      needs_refund   = x.needs_refund and new_status <> 'refunded',
      refunded_at    = case when p_refunded > 0 then coalesce(x.refunded_at, now()) end
  where x.id = o.id;
  return new_status;
end;
$$;
revoke all on function public.battlepack_record_refund(text, text, integer) from public, anon, authenticated;
grant execute on function public.battlepack_record_refund(text, text, integer) to service_role;

create or replace function public.battlepack_record_dispute(p_intent text, p_account text, p_status text)
returns boolean
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  update public.battlepack_orders o set dispute_status = p_status
  where o.payment_intent_id = p_intent and o.stripe_account_id = p_account;
  return found;
end;
$$;
revoke all on function public.battlepack_record_dispute(text, text, text) from public, anon, authenticated;
grant execute on function public.battlepack_record_dispute(text, text, text) to service_role;

-- ── Existing functions, taught about money ──────────────────────────────────
--
-- Each is the live definition with only the lines marked PAYMENTS changed.

-- Joining a paid event without paying is refused, and people at the checkout
-- count towards full.
CREATE OR REPLACE FUNCTION public.battlepack_join(lookup text, faction uuid DEFAULT NULL::uuid, team uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    me      uuid := auth.uid();
    target  public.battlepacks%ROWTYPE;
    going   integer;
    waiting boolean := false;
BEGIN
    IF me IS NULL THEN
        RETURN false;
    END IF;

    SELECT p.* INTO target
    FROM public.battlepack_slugs s
    JOIN public.battlepacks p ON p.id = s.pack_id
    WHERE s.slug = lower(trim(lookup))
      AND p.status = 'published'
    FOR UPDATE OF p;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    IF target.registration_mode <> 'battlepack' THEN
        RAISE EXCEPTION 'This event does not take sign-ups on BattlePack.'
            USING ERRCODE = '42501';
    END IF;

    IF (faction IS NOT NULL OR team IS NOT NULL) AND target.signup_locked THEN
        RAISE EXCEPTION 'The organiser has locked choices for this event; you can still sign up and they will place you.'
            USING ERRCODE = '42501';
    END IF;

    -- Dropping out is not undone by signing up again.
    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me AND pt.dropped_at IS NOT NULL) THEN
        RAISE EXCEPTION 'You dropped out of this event. Ask the organiser to put you back in.'
            USING ERRCODE = '42501';
    END IF;

    IF EXISTS (SELECT 1 FROM public.battlepack_participants pt
               WHERE pt.pack_id = target.id AND pt.user_id = me) THEN
        RETURN true;
    END IF;

    -- PAYMENTS: the place follows the payment, through battlepack_begin_order.
    IF target.payment_mode = 'native' THEN
        RAISE EXCEPTION 'This event is paid for when you sign up. Refresh the page to pay.'
            USING ERRCODE = '42501';
    END IF;

    IF target.player_cap IS NOT NULL THEN
        SELECT count(*) INTO going
        FROM public.battlepack_participants pt
        WHERE pt.pack_id = target.id AND NOT pt.waitlisted AND pt.dropped_at IS NULL;
        -- PAYMENTS: held places count.
        waiting := going + public.battlepack_held_places(target.id, me) >= target.player_cap;
        -- NEW: no waitlist means full is full.
        IF waiting AND NOT target.waitlist_open THEN
            RAISE EXCEPTION 'This event is full.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    PERFORM public.battlepack_check_choice(target.id, me, faction, team, NOT waiting);

    INSERT INTO public.battlepack_participants (pack_id, user_id, faction_id, team_id, waitlisted, waitlisted_at)
    VALUES (target.id, me, faction, team, waiting, CASE WHEN waiting THEN now() END);

    RETURN true;
END;
$function$;

-- A paid event never moves anybody up by itself: nobody can be moved into owing
-- money. Places held at the checkout are not free ones.
CREATE OR REPLACE FUNCTION public.battlepack_promote_waitlist(pack uuid, skip uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  cap   integer;
  mode  text;  -- PAYMENTS
  going integer;
begin
  select p.player_cap, p.payment_mode into cap, mode from public.battlepacks p where p.id = pack for update;
  if not found then
    return;
  end if;

  -- PAYMENTS
  if mode = 'native' then
    return;
  end if;

  select count(*) + public.battlepack_held_places(pack) into going
  from public.battlepack_participants pt
  where pt.pack_id = pack and not pt.waitlisted and pt.dropped_at is null;

  update public.battlepack_participants pt
  set waitlisted = false, waitlisted_at = null
  where pt.pack_id = pack
    and pt.waitlisted
    and pt.user_id in (
      select w.user_id
      from public.battlepack_participants w
      where w.pack_id = pack and w.waitlisted
        and w.user_id is distinct from skip
      order by w.waitlisted_at nulls first, w.joined_at
      limit case when cap is null then null else greatest(cap - going, 0) end
    );
end;
$function$;

-- A team's places include those held at the checkout.
CREATE OR REPLACE FUNCTION public.battlepack_check_choice(pack uuid, who uuid, faction uuid, team uuid, strict boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  p     public.battlepacks%rowtype;
  t     public.battlepack_teams%rowtype;
  taken integer;
begin
  select * into p from public.battlepacks where id = pack;
  if not found then
    raise exception 'No such event.' using errcode = 'P0002';
  end if;

  if faction is not null then
    if p.game_id is null then
      raise exception 'This event is not for one game, so there is no faction to pick.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.game_factions f where f.id = faction and f.game_id = p.game_id) then
      raise exception 'That faction is not one of this game''s.' using errcode = '22023';
    end if;
  end if;

  if team is not null then
    if strict and p.team_mode <> 'player' then
      raise exception 'The organiser decides the teams for this event.' using errcode = '42501';
    end if;

    select * into t from public.battlepack_teams where id = team for update;
    if not found or t.pack_id <> pack then
      raise exception 'That team is not part of this event.' using errcode = '22023';
    end if;

    if strict and t.capacity is not null then
      select count(*) into taken
      from public.battlepack_participants pt
      where pt.team_id = team and pt.user_id <> who and not pt.waitlisted and pt.dropped_at is null;
      -- PAYMENTS
      taken := taken + (
        select count(*) from public.battlepack_orders o
        where o.team_id = team and o.user_id <> who and o.status = 'pending'
      );
      if taken >= t.capacity then
        raise exception 'That team is full.' using errcode = 'P0001';
      end if;
    end if;
  end if;
end;
$function$;

-- A walk-in's "paid in person" goes with them to their account.
CREATE OR REPLACE FUNCTION public.battlepack_assign_guest(pack uuid, guest uuid, target_handle text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me     uuid := auth.uid();
  g      public.battlepack_participants%rowtype;
  gname  text;
  target uuid;
  thandle text;
  t      public.battlepack_participants%rowtype;
begin
  if me is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.can_edit_battlepack(pack) then
    raise exception 'You cannot edit this event.' using errcode = '42501';
  end if;

  select gu.name into gname from public.battlepack_guests gu where gu.id = guest and gu.pack_id = pack;
  if gname is null then
    raise exception 'That walk-in is not part of this event.' using errcode = 'P0002';
  end if;

  select * into g from public.battlepack_participants pt
  where pt.pack_id = pack and pt.user_id = guest
  for update;
  if not found then
    raise exception 'That walk-in is not on the roster.' using errcode = 'P0002';
  end if;

  select up.id, up.handle into target, thandle
  from public.user_profiles up
  where lower(up.handle) = lower(trim(leading '@' from trim(target_handle)));
  if target is null then
    raise exception 'No user with that username.' using errcode = 'P0002';
  end if;

  -- Lock the pack row so two organisers cannot link into the same seat at once.
  perform 1 from public.battlepacks p where p.id = pack for update;

  select * into t from public.battlepack_participants pt
  where pt.pack_id = pack and pt.user_id = target
  for update;

  if not found then
    -- MOVE.
    insert into public.battlepack_participants
      (pack_id, user_id, joined_at, added_by, faction_id, team_id, waitlisted, waitlisted_at, dropped_at)
    values
      (pack, target, g.joined_at, coalesce(g.added_by, me), g.faction_id, g.team_id, g.waitlisted, g.waitlisted_at, g.dropped_at);
  else
    -- MERGE. Refuse a clash first, with a sentence saying what clashed.
    if exists (
      select 1 from public.battlepack_matches m
      where m.pack_id = pack
        and ((m.player_a = guest and m.player_b = target) or (m.player_a = target and m.player_b = guest))
    ) then
      raise exception '@% and % played each other in this event, so they cannot be the same person. Remove that match first.', thandle, gname
        using errcode = '23505';
    end if;
    if exists (
      select 1
      from public.battlepack_matches mg
      join public.battlepack_matches mt
        on mt.pack_id = mg.pack_id
       and mt.segment_id is not distinct from mg.segment_id
       and mt.item_id    is not distinct from mg.item_id
      where mg.pack_id = pack
        and (mg.player_a = guest or mg.player_b = guest)
        and (mt.player_a = target or mt.player_b = target)
    ) or exists (
      select 1
      from public.battlepack_scores sg
      join public.battlepack_scores st
        on st.pack_id = sg.pack_id
       and st.segment_id is not distinct from sg.segment_id
       and st.item_id    is not distinct from sg.item_id
      where sg.pack_id = pack and sg.user_id = guest and st.user_id = target
    ) then
      raise exception '@% and % both have a match or a score in the same round. Remove one of them first.', thandle, gname
        using errcode = '23505';
    end if;

    update public.battlepack_participants pt
    set joined_at     = least(t.joined_at, g.joined_at),
        faction_id    = coalesce(t.faction_id, g.faction_id),
        team_id       = coalesce(t.team_id, g.team_id),
        -- The walk-in held a place; the person keeps it.
        waitlisted    = t.waitlisted and g.waitlisted,
        waitlisted_at = case when t.waitlisted and g.waitlisted then least(t.waitlisted_at, g.waitlisted_at) end,
        dropped_at    = case when t.waitlisted and g.waitlisted then null else t.dropped_at end
    where pt.pack_id = pack and pt.user_id = target;
  end if;

  -- The guest's results become the user's. The participant-pair foreign keys
  -- are satisfied because the target row now exists; the triggers re-check
  -- the round and the one-match rule on every row.
  update public.battlepack_scores sc set user_id = target
  where sc.pack_id = pack and sc.user_id = guest;
  update public.battlepack_matches m set player_a = target
  where m.pack_id = pack and m.player_a = guest;
  update public.battlepack_matches m set player_b = target
  where m.pack_id = pack and m.player_b = guest;

  -- PAYMENTS: unless the person already has an order of their own.
  if exists (
    select 1 from public.battlepack_orders o
    where o.pack_id = pack and o.user_id = target and o.status in ('pending', 'paid')
  ) then
    update public.battlepack_orders o set status = 'voided'
    where o.pack_id = pack and o.user_id = guest and o.status = 'paid';
  else
    update public.battlepack_orders o set user_id = target
    where o.pack_id = pack and o.user_id = guest and o.status = 'paid';
  end if;

  -- Gone: the AFTER DELETE trigger deletes the guest row. Nothing cascades
  -- from this delete any more, because nothing points at the guest's key.
  delete from public.battlepack_participants pt
  where pt.pack_id = pack and pt.user_id = guest;

  return target;
end;
$function$;

-- The event page learns the price, the link, and whether checkout is open.
CREATE OR REPLACE FUNCTION public.battlepack_by_slug(lookup text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(
    (
      select case
        when s.pack_id is null then
          jsonb_build_object('state', 'gone', 'display_slug', s.display_slug)

        when p.status <> 'published' then
          jsonb_build_object('state', 'withdrawn', 'display_slug', s.display_slug)

        else jsonb_build_object(
          'state',        'published',
          'display_slug', s.display_slug,
          'pack', jsonb_build_object(
            'id',               p.id,
            'name',             p.name,
            'game_id',          p.game_id,
            'location_id',      p.location_id,
            'host_location_id', p.host_location_id,
            'starts_on',        p.starts_on,
            'ends_on',          p.ends_on,
            'starts_at',        p.starts_at,
            'timeline',         p.timeline,
            'schedule_shape',   p.schedule_shape,
            'recurrence',       p.recurrence,
            'interval_weeks',   p.interval_weeks,
            'days_of_week',     p.days_of_week,
            'week_of_month',    p.week_of_month,
            'until_date',       p.until_date,
            'round_length_weeks', p.round_length_weeks,
            'format',           p.format,
            'event_style',       p.event_style,
            'description',      p.description,
            'banner_path',      p.banner_path,
            'banner_aspect',    p.banner_aspect,
            'status',           p.status,
            'slug',             p.slug,
            'team_mode',        p.team_mode,
            'signup_locked',    p.signup_locked,
            'teams_public',     p.teams_public,
            'registration_mode', p.registration_mode,
            'address_override',  p.address_override,
            'player_cap',        p.player_cap,
            'waitlist_open',     p.waitlist_open,
            'scores_public',     p.scores_public,
            'scoring_scheme',    p.scoring_scheme,
            'matches_arranged',  p.matches_arranged,
            'cut_round',         p.cut_round,
            'cut_top',           p.cut_top,
            'dropped_public',    p.dropped_public,
            -- PAYMENTS
            'payment_mode',      p.payment_mode,
            'entry_price_cents', case when p.payment_mode <> 'free' then p.entry_price_cents end,
            'entry_currency',    case when p.payment_mode <> 'free' then p.entry_currency end,
            'payment_url',       case when p.payment_mode = 'link' then p.payment_url end
          ),
          -- PAYMENTS: places held at the checkout, and whether it is open.
          'held', public.battlepack_held_places(p.id),
          'payments_ready', p.payment_mode = 'native'
            and p.entry_price_cents is not null
            and exists (
              select 1 from public.battlepack_seller_account(p.id) a where a.currency = p.entry_currency
            ),
          'game', (
            select jsonb_build_object('id', g.id, 'name', g.name, 'slug', g.slug,
                                      'icon', g.icon, 'image', g.image)
            from games g where g.id = p.game_id
          ),
          'venue', (
            select jsonb_build_object('id', l.id, 'name', l.name, 'address', l.address,
                                      'kind', l.kind, 'icon', l.icon)
            from locations l where l.id = p.location_id
          ),
          'host', (
            select jsonb_build_object('id', h.id, 'name', h.name, 'icon', h.icon, 'slug', h.slug)
            from locations h where h.id = p.host_location_id
          ),
          'creator', (
            select jsonb_build_object('name', coalesce(nullif(up.username, ''), nullif(up.handle, '')))
            from user_profiles up where up.id = p.owner_id
          ),
          'categories', coalesce((
            select jsonb_agg(jsonb_build_object(
              'pack_id',      c.pack_id,
              'category_key', c.category_key,
              'hidden',       c.hidden,
              'sort_order',   c.sort_order,
              'content',      c.content
            ))
            from battlepack_categories c where c.pack_id = p.id
          ), '[]'::jsonb),
          'going', (
            select count(*) from battlepack_participants pt
            where pt.pack_id = p.id and not pt.waitlisted and pt.dropped_at is null
          ),
          'waiting', (
            select count(*) from battlepack_participants pt where pt.pack_id = p.id and pt.waitlisted
          ),
          -- NEW: a walk-in's name where a handle would be.
          'dropped', case when p.scores_public then coalesce((
            select jsonb_agg(coalesce(up.handle, g.name) order by pt.dropped_at)
            from battlepack_participants pt
            left join user_profiles up on up.id = pt.user_id
            left join battlepack_guests g on g.id = pt.user_id and g.pack_id = pt.pack_id
            where pt.pack_id = p.id and pt.dropped_at is not null
          ), '[]'::jsonb) else '[]'::jsonb end,
          -- NEW: which labels are walk-ins, so readers draw them without the @.
          'guests', case when p.scores_public or p.teams_public then coalesce((
            select jsonb_agg(g.name order by g.name)
            from battlepack_guests g
            where g.pack_id = p.id
          ), '[]'::jsonb) else '[]'::jsonb end,
          'teams', public.battlepack_teams_json(p.id, p.teams_public),
          'factions', coalesce((
            select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name)
                             order by f.sort_order, f.name)
            from game_factions f where f.game_id = p.game_id
          ), '[]'::jsonb),
          'segments', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id',        sg.id,
              'pack_id',   sg.pack_id,
              'ordinal',   sg.ordinal,
              'starts_on', sg.starts_on,
              'ends_on',   sg.ends_on,
              'starts_at', sg.starts_at,
              'ends_at',   sg.ends_at,
              'label',     sg.label,
              'kind',      sg.kind
            ) order by sg.ordinal)
            from battlepack_schedule_segments sg where sg.pack_id = p.id
          ), '[]'::jsonb),
          'schedule', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id',               i.id,
              'pack_id',          i.pack_id,
              'segment_id',       i.segment_id,
              'ordinal',          i.ordinal,
              'kind',             i.kind,
              'label',            i.label,
              'duration_minutes', i.duration_minutes
            ) order by i.ordinal)
            from battlepack_schedule_items i where i.pack_id = p.id
          ), '[]'::jsonb),
          -- NEW: the club's or store's pages this event points at.
          'pages', public.battlepack_pages_json(p.id),
          'scores', case when p.scores_public then public.battlepack_scores_json(p.id) else '[]'::jsonb end,
          'matches', case when p.scores_public then public.battlepack_matches_json(p.id) else '[]'::jsonb end
        )
      end
      from battlepack_slugs s
      left join battlepacks p on p.id = s.pack_id
      where s.slug = lower(trim(lookup))
    ),
    jsonb_build_object('state', 'unknown')
  );
$function$;
