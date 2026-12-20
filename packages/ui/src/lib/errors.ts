/**
 * errors.ts — turn whatever went wrong into something a person can read.
 *
 * EVERY error that reaches the screen goes through friendlyError(). Nothing a
 * user sees should mention a relation, a constraint, a column or a status code:
 * "new row for relation "location_profiles" violates check constraint
 * "location_profiles_rules_len"" told a club admin nothing, when the truth was
 * "that's too long".
 *
 * Three kinds of message arrive here, and they need telling apart:
 *
 *   1. Ones we wrote for people. Our own database functions raise them
 *      ("Keep About to 200 words or fewer", "@sam is already your friend"),
 *      and so does Supabase Auth ("Invalid login credentials"). These pass
 *      through untouched — they are already the best wording there is.
 *   2. Technical ones we recognise — a constraint, a permission, an expired
 *      session, no network, a file too big. These are translated.
 *   3. Technical ones we don't. These become `fallback`, which the caller
 *      should write for the action that failed ("Couldn't save the profile.").
 *
 * Whenever a message is replaced, the original is logged to the console, so
 * nothing is lost for whoever is debugging.
 *
 * It is safe to call twice: a message it has already produced is plain, so it
 * comes back unchanged. That matters because errors are often translated where
 * they are thrown and again where they are shown.
 *
 * USAGE:
 *   if (error) { setError(friendlyError(error, 'Couldn’t save your changes.')); return; }
 *   catch (e) { setError(friendlyError(e)); }
 */

export const GENERIC_ERROR = 'Something went wrong. Please try again.';

const TOO_LONG      = 'That text is too long. Please shorten it and try again.';
const NOT_VALID     = 'Something you entered isn’t valid. Please check it and try again.';
const ALREADY_THERE = 'That already exists.';
const NAME_TAKEN    = 'That name is already taken. Please choose another.';
const NO_PERMISSION = 'You don’t have permission to do that.';
const SIGNED_OUT    = 'Your session has expired. Please sign in again.';
const OFFLINE       = 'Couldn’t reach the server. Check your connection and try again.';
const TOO_SLOW      = 'That took too long. Please try again.';
const NOT_FOUND     = 'We couldn’t find that. It may have been removed.';
const UNAVAILABLE   = 'That isn’t available right now. Refresh the page and try again.';
const IN_USE        = 'This is still being used elsewhere, so it can’t be removed.';
const MISSING_LINK  = 'Something this depends on no longer exists. Refresh the page and try again.';
const REQUIRED      = 'Something required is missing. Please fill it in and try again.';
const FILE_TOO_BIG  = 'That file is too large. Please choose a smaller one.';
const FILE_TYPE     = 'That file type isn’t supported.';
const TOO_MANY      = 'Too many attempts. Please wait a moment and try again.';

/**
 * Constraints worth their own sentence. Anything not listed falls back on what
 * its name ends in (see constraintMessage), so a new constraint named in the
 * house style — `_len`, `_sane`, `_known` — reads sensibly without an entry.
 */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  location_profiles_rules_len:    'That’s too long. Please keep it under about 3,000 words.',
  location_profiles_about_len:    'About is too long. Please keep it to 200 words or fewer.',
  location_profiles_tagline_len:  'The tagline is too long. Please keep it to 60 characters or fewer.',
  location_profiles_links_array:  'That’s too many links. You can have up to 8.',
  club_venues_one_home:           'A club can only have one home venue.',
  battlepacks_has_an_organisation: 'An event needs a venue or a club running it.',
  battlepacks_entry_price_check:  'The entry price has to be between 1 and 2,000.',
  battlepacks_payment_url_check:  'A payment link has to start with https://',
};

function constraintMessage(name: string, unique: boolean): string {
  if (CONSTRAINT_MESSAGES[name]) return CONSTRAINT_MESSAGES[name];
  if (unique) return /handle|slug|username|name/.test(name) ? NAME_TAKEN : ALREADY_THERE;
  if (/_(len|length|max_len|too_long)$/.test(name)) return TOO_LONG;
  return NOT_VALID;
}

interface ErrorParts { message: string; code: string; status: number | null }

function parts(error: unknown): ErrorParts {
  if (typeof error === 'string') return { message: error, code: '', status: null };
  if (error && typeof error === 'object') {
    const e = error as { message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown; error_description?: unknown };
    const status = Number(e.status ?? e.statusCode);
    return {
      message: String(e.message ?? e.error_description ?? ''),
      code:    e.code == null ? '' : String(e.code),
      status:  Number.isFinite(status) && status > 0 ? status : null,
    };
  }
  return { message: '', code: '', status: null };
}

/**
 * Does this read like something a machine wrote? Database vocabulary, runtime
 * errors, protocol noise, or a bare snake_case identifier (an @handle may
 * contain underscores, so one straight after "@" doesn't count).
 */
const TECHNICAL = new RegExp([
  'violates', 'constraint', 'relation "', 'column "?\\w', 'schema cache', 'syntax error',
  'null value', 'duplicate key', 'PGRST\\d+', '\\bJWT\\b', 'row-level security', 'permission denied',
  'function \\w+\\.', 'operator does not exist', 'invalid input', 'does not exist',
  '\\bundefined\\b', 'is not a function', 'Cannot read', 'Unexpected token', '\\bJSON\\b',
  'status code', 'ECONN', 'deadlock', '\\bSQL\\b', '\\bRPC\\b', 'HTTP \\d{3}', 'Bad Request',
  'Internal Server Error', '(?<![@\\w])[a-z]+_[a-z_]+\\b',
].join('|'), 'i');

function translate({ message, code, status }: ErrorParts): string | null {
  // Network and session first: they are about the connection, not the request.
  if (/Failed to fetch|NetworkError|Load failed|network request failed|ERR_INTERNET|ECONN/i.test(message)) return OFFLINE;
  if (code === 'PGRST301' || /JWT expired|invalid JWT|refresh_token_not_found|session_not_found/i.test(message)) return SIGNED_OUT;
  if (status === 429 || /rate limit|too many requests/i.test(message)) return TOO_MANY;

  // Storage.
  if (status === 413 || /exceeded the maximum allowed size|payload too large|object too large/i.test(message)) return FILE_TOO_BIG;
  if (/mime type .* is not supported|invalid mime type/i.test(message)) return FILE_TYPE;

  // Postgres, by what it said broke.
  const check = message.match(/violates check constraint "([^"]+)"/);
  if (check) return constraintMessage(check[1], false);
  const unique = message.match(/duplicate key value violates unique constraint "([^"]+)"/);
  if (unique) return constraintMessage(unique[1], true);
  if (/violates foreign key constraint/.test(message)) {
    return /is still referenced|update or delete/.test(message) ? IN_USE : MISSING_LINK;
  }
  if (/violates not-null constraint|null value in column/.test(message)) return REQUIRED;
  if (/value too long for type/.test(message) || code === '22001') return TOO_LONG;
  if (/row-level security|permission denied/i.test(message)) return NO_PERMISSION;
  if (code === '57014' || /statement timeout|canceling statement/i.test(message)) return TOO_SLOW;
  if (code === 'PGRST116') return NOT_FOUND;
  if (code === 'PGRST202' || code === '42883' || /could not find the function|schema cache/i.test(message)) return UNAVAILABLE;
  if (/invalid input syntax/.test(message) || code === '22P02') return NOT_VALID;

  // A code with nothing readable attached.
  if (TECHNICAL.test(message)) {
    if (code === '23505') return ALREADY_THERE;
    if (code === '23514') return NOT_VALID;
    if (code === '23503') return MISSING_LINK;
    if (code === '23502') return REQUIRED;
    if (code === '42501' || status === 403) return NO_PERMISSION;
    if (status === 401) return SIGNED_OUT;
    if (status === 404) return NOT_FOUND;
  }
  return null;
}

/**
 * A message fit to show someone, from anything that can be caught or returned:
 * a Supabase error object, an Error, a string, or nothing at all.
 *
 * `fallback` is used when the error is technical and unrecognised, or empty —
 * write it for the action that failed.
 */
export function friendlyError(error: unknown, fallback: string = GENERIC_ERROR): string {
  const p = parts(error);
  const message = p.message.trim();
  if (!message) return fallback;

  const translated = translate({ ...p, message });
  if (translated) {
    if (translated !== message) console.error('[friendlyError]', error);
    return translated;
  }

  if (TECHNICAL.test(message)) {
    console.error('[friendlyError]', error);
    return fallback;
  }

  // Written for people already — ours, or Supabase Auth's.
  return message;
}

const RESET_EMAIL_LIMITED =
  'We can’t send another email just now. Please try again in a few minutes. ' +
  'If you signed up with Google, use Continue with Google instead — you don’t need a password.';

/**
 * The "Lost password?" button's error. Supabase Auth's email cap is shared by
 * the whole project, so a 429 here usually isn't anything this person did —
 * "Too many attempts" would blame them for it. And a Google sign-up asking for
 * a reset most likely just needs pointing back at the Google button.
 */
export function passwordResetError(error: unknown): string {
  const { message, code, status } = parts(error);
  if (status === 429 || code === 'over_email_send_rate_limit' || /rate limit|too many requests/i.test(message)) {
    console.error('[passwordResetError]', error);
    return RESET_EMAIL_LIMITED;
  }
  return friendlyError(error, 'Couldn’t send the reset email. Please try again.');
}
