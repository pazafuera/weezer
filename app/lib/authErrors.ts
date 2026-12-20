/**
 * User-facing copy for auth failures.
 *
 * Supabase auth errors are written for developers, not fans — and
 * some are written for the project OWNER. When the Supabase project
 * itself is restricted (e.g. the org went over its egress quota),
 * the Auth API answers with "Service for this project is restricted
 * due to the following violations: exceed_egress_quota. The project
 * owner must upgrade their plan or remove spend caps to restore
 * service." Rendering that verbatim tells a visitor the site's
 * backend is broken and there is nothing they can do — so every
 * auth surface routes its errors through friendlyAuthError() and
 * the raw message never reaches the page.
 *
 * What the client actually hands us (auth-js 2.118): the error is
 * an AuthApiError whose `message` is lifted from the response
 * body's msg/message/error_description field, with `status` and —
 * for GoTrue's own errors — a machine `code`. The platform-level
 * restriction is enforced OUTSIDE GoTrue and carries no stable
 * code, so the message text is the only reliable signal for it;
 * the matcher keys on its distinctive substrings and also checks
 * the code field in case one ever appears. Everything unmatched
 * falls to a generic line — never the raw message.
 */

/**
 * An error whose message was written BY THE APP for the user
 * (form validation, "username taken", …) and thrown through the
 * same catch blocks that receive Supabase errors. The tag lets
 * friendlyAuthError pass that copy through untouched while still
 * mapping everything Supabase produced.
 */
export class UserFacingAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserFacingAuthError';
  }
}

export function userFacingAuthError(message: string): UserFacingAuthError {
  return new UserFacingAuthError(message);
}

const RESTRICTED =
  'Sign-in is temporarily unavailable — the site has hit a limit on our end. Please try again later.';
const INVALID_CREDENTIALS =
  "That email and password don't match. Try again, or use Forgot password.";
const EMAIL_NOT_CONFIRMED =
  'Confirm your email first — check your inbox for the link.';
const RATE_LIMITED = 'Too many tries — give it a minute and try again.';
const NETWORK =
  "Can't reach the server — check your connection and try again.";
const GENERIC = 'Something went wrong. Please try again.';

export function friendlyAuthError(error: unknown): string {
  // App-authored copy thrown on purpose: already user-facing.
  if (error instanceof UserFacingAuthError) return error.message;

  const err = error as {
    message?: unknown;
    error_description?: unknown;
    code?: unknown;
    status?: unknown;
  } | null;

  const rawMessage =
    [err?.error_description, err?.message].find(
      (v): v is string => typeof v === 'string' && v.length > 0
    ) ?? '';
  const message = rawMessage.toLowerCase();
  const code = typeof err?.code === 'string' ? err.code.toLowerCase() : '';
  const signal = `${message} ${code}`;

  // Project restricted by the platform (quota / spend caps). No
  // stable error code exists for this state — these substrings
  // are the signal (see the header note).
  if (
    signal.includes('exceed_egress_quota') ||
    signal.includes('restricted due to the following violations') ||
    signal.includes('spend caps')
  ) {
    return RESTRICTED;
  }

  if (
    message.includes('invalid login credentials') ||
    code === 'invalid_credentials'
  ) {
    return INVALID_CREDENTIALS;
  }

  if (
    message.includes('email not confirmed') ||
    code === 'email_not_confirmed'
  ) {
    return EMAIL_NOT_CONFIRMED;
  }

  if (
    code === 'over_request_rate_limit' ||
    err?.status === 429 ||
    message.includes('too many requests') ||
    message.includes('rate limit')
  ) {
    return RATE_LIMITED;
  }

  if (
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('load failed')
  ) {
    return NETWORK;
  }

  return GENERIC;
}
