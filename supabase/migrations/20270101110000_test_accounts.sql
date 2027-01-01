-- ============================================================
-- test_accounts: a dummy account per admin, for trying things out
--
-- "Use Test Account" in the user menu signs an admin in to an account of
-- their own making, with its own collection, bookings and events. The
-- test-account Edge Function creates it on first use and is the only thing
-- that reads or writes this table.
--
-- A row here is what makes an account one an admin may be signed in to, so
-- nothing may add an EXISTING account: the function only ever inserts the one
-- it has just created. There are no policies and no client grants on purpose.
--
-- Purely additive.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.test_accounts (
    user_id    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
    owner_id   uuid NOT NULL UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT test_accounts_not_self CHECK (user_id <> owner_id)
);

ALTER TABLE public.test_accounts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.test_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.test_accounts TO service_role;
