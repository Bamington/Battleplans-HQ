-- 20261219110000_battlepack_payments_sweep.sql
--
-- A clock for payments-sweep. Stripe tells us when a checkout ends; this asks
-- about the ones it seems to have forgotten, so a lost message cannot hold a
-- place in an event for ever.
--
-- Apply AFTER payments-sweep is deployed. The first scheduled job in this
-- database, so it also turns pg_cron on.

create extension if not exists pg_cron;

create or replace function public.battlepack_sweep_orders()
returns void
language plpgsql security definer
set search_path to 'public', 'extensions', 'vault', 'pg_temp'
as $$
declare
  v_secret text;
begin
  -- Almost always nothing, and then nothing is called.
  if not exists (
    select 1 from public.battlepack_orders o
    where o.needs_refund or (o.status = 'pending' and o.created_at < now() - interval '45 minutes')
  ) then
    return;
  end if;

  -- The pack-specific secret when both exist, as notify_battlepack_change does.
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name in ('pack_webhook_secret', 'booking_webhook_secret')
  order by name desc limit 1;
  if v_secret is null then
    raise warning 'battlepack_sweep_orders: no webhook secret in vault, skipping';
    return;
  end if;

  perform net.http_post(
    url     := 'https://dezjjuumsrpfioyfhyzg.supabase.co/functions/v1/payments-sweep',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-booking-secret', v_secret),
    body    := '{}'::jsonb
  );
end;
$$;
revoke all on function public.battlepack_sweep_orders() from public, anon, authenticated;

-- Scheduling under a name that exists replaces it, so this is safe to run again.
select cron.schedule('battlepack-payments-sweep', '*/10 * * * *', 'select public.battlepack_sweep_orders()');
