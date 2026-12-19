/**
 * friendlyError lives in packages/ui, which has no test runner of its own —
 * this app does, so its tests live here. Imported by path rather than through
 * '@battleplans/ui' so the test doesn't boot the Supabase client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { friendlyError, passwordResetError, GENERIC_ERROR } from '../../../../packages/ui/src/lib/errors';

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

/** Messages written for people must come back exactly as they went in. */
const passesThrough = (error: { message: string; code?: string; status?: number } | string) =>
  expect(friendlyError(error)).toBe(typeof error === 'string' ? error : error.message);

describe('friendlyError', () => {
  it('explains the check constraint that started this', () => {
    const got = friendlyError({
      code: '23514',
      message: 'new row for relation "location_profiles" violates check constraint "location_profiles_rules_len"',
    });
    expect(got).toMatch(/too long/);
    expect(got).not.toMatch(/relation|constraint|location_profiles/);
  });

  it('names the payment limits', () => {
    const said = (name: string) => friendlyError({ code: '23514', message: `new row for relation "battlepacks" violates check constraint "${name}"` });
    expect(said('battlepacks_entry_price_check')).toMatch(/between 1 and 2,000/);
    expect(said('battlepacks_payment_url_check')).toMatch(/https/);
  });

  it('reads an unlisted constraint from how it is named', () => {
    expect(friendlyError({ code: '23514', message: 'new row for relation "x" violates check constraint "things_title_len"' })).toMatch(/too long/);
    expect(friendlyError({ code: '23514', message: 'new row for relation "x" violates check constraint "battlepacks_event_style_known"' })).toMatch(/isn’t valid/);
    expect(friendlyError({ code: '23505', message: 'duplicate key value violates unique constraint "user_profiles_handle_key"' })).toMatch(/already taken/);
    expect(friendlyError({ code: '23505', message: 'duplicate key value violates unique constraint "bookings_pkey"' })).toMatch(/already exists/);
  });

  it('leaves alone what our own functions and Supabase Auth wrote for people', () => {
    passesThrough({ code: '23514', message: 'Keep About to 200 words or fewer' });
    passesThrough({ code: '42501', message: "Only this location's admins can edit its profile" });
    passesThrough({ code: '23514', message: 'Links must start with http:// or https://' });
    // An @handle may contain underscores without being a column name.
    passesThrough({ code: '23505', message: '@sam_the_great is already your friend' });
    passesThrough({ message: 'Invalid login credentials', status: 400 });
    passesThrough('Please enter a name.');
  });

  it('translates the database', () => {
    expect(friendlyError({ code: '23503', message: 'update or delete on table "games" violates foreign key constraint "x" on table "y"' })).toMatch(/still being used/);
    expect(friendlyError({ code: '23503', message: 'insert or update on table "a" violates foreign key constraint "b"' })).toMatch(/no longer exists/);
    expect(friendlyError({ code: '23502', message: 'null value in column "name" of relation "boxes" violates not-null constraint' })).toMatch(/required is missing/);
    expect(friendlyError({ code: '42501', message: 'new row violates row-level security policy for table "bookings"' })).toMatch(/permission/);
    expect(friendlyError({ code: '42501', message: 'permission denied for table user_profiles' })).toMatch(/permission/);
    expect(friendlyError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })).toMatch(/couldn’t find/);
    expect(friendlyError({ code: 'PGRST202', message: 'Could not find the function public.foo(p_x) in the schema cache' })).toMatch(/Refresh the page/);
    expect(friendlyError({ code: '22P02', message: 'invalid input syntax for type uuid: "abc"' })).toMatch(/isn’t valid/);
  });

  it('translates the session, the network and storage', () => {
    expect(friendlyError({ code: 'PGRST301', message: 'JWT expired' })).toMatch(/sign in again/);
    expect(friendlyError(new TypeError('Failed to fetch'))).toMatch(/connection/);
    expect(friendlyError({ statusCode: '413', message: 'The object exceeded the maximum allowed size' })).toMatch(/too large/);
    expect(friendlyError({ message: 'mime type image/heic is not supported' })).toMatch(/file type/);
  });

  it('falls back on anything technical it does not recognise, or nothing at all', () => {
    expect(friendlyError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(GENERIC_ERROR);
    expect(friendlyError({ code: '22023', message: 'p_profile must be an object' }, 'Couldn’t save.')).toBe('Couldn’t save.');
    expect(friendlyError(null, 'Couldn’t save.')).toBe('Couldn’t save.');
    expect(friendlyError(undefined)).toBe(GENERIC_ERROR);
  });

  it('is stable when applied twice — thrown friendly, then shown', () => {
    const raw = [
      { code: '23514', message: 'new row for relation "x" violates check constraint "location_profiles_rules_len"' },
      { code: '42501', message: 'permission denied for table user_profiles' },
      new TypeError('Failed to fetch'),
      new TypeError('x is not a function'),
    ];
    for (const e of raw) {
      const once = friendlyError(e);
      expect(friendlyError(once)).toBe(once);
      expect(friendlyError(new Error(once))).toBe(once);
    }
  });

  it('logs the original whenever it replaces a message', () => {
    friendlyError({ code: '42501', message: 'permission denied for table user_profiles' });
    expect(console.error).toHaveBeenCalledTimes(1);
    friendlyError({ code: '23514', message: 'Keep About to 200 words or fewer' });
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe('passwordResetError', () => {
  it('does not blame the person for the project-wide email cap', () => {
    const got = passwordResetError({ status: 429, code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' });
    expect(got).not.toMatch(/too many attempts/i);
    expect(got).toMatch(/Continue with Google/);
  });

  it('catches the cap by message alone', () => {
    expect(passwordResetError({ message: 'email rate limit exceeded' })).toMatch(/Continue with Google/);
  });

  it('leaves other errors to friendlyError', () => {
    expect(passwordResetError({ message: 'Failed to fetch' })).toBe(friendlyError({ message: 'Failed to fetch' }));
    expect(passwordResetError({ message: 'relation "x" does not exist' })).toBe('Couldn’t send the reset email. Please try again.');
  });
});
