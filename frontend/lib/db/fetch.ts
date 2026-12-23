/**
 * Fetch used by the admin Supabase client: bounded and single-attempt.
 *
 * postgrest-js retries failed reads (network errors, 503, 520) with 1s + 2s + 4s
 * of backoff, and supabase-js offers no client-wide switch for it. With the
 * database down, that turned every page into a 7s wait. Reporting those failures
 * as a plain gateway error, which postgrest-js does not retry, lets callers show
 * their "unavailable" state straight away.
 */

export const DB_READ_TIMEOUT_MS = 3_000;
/** Longer than reads: an aborted write may still have been applied. */
export const DB_WRITE_TIMEOUT_MS = 8_000;

const RETRIED_STATUSES = new Set([503, 520]);

function unavailable(message: string): Response {
  return new Response(JSON.stringify({ code: "DB_UNAVAILABLE", message }), {
    status: 504,
    headers: { "Content-Type": "application/json" },
  });
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const cause = error.cause;
  return cause instanceof Error ? `${error.message}: ${cause.message}` : error.message;
}

export async function dbFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const isRead = method === "GET" || method === "HEAD";
  const timeout = AbortSignal.timeout(
    isRead ? DB_READ_TIMEOUT_MS : DB_WRITE_TIMEOUT_MS,
  );
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;

  try {
    const res = await fetch(input, { ...init, signal });
    return RETRIED_STATUSES.has(res.status)
      ? unavailable(`Database responded with HTTP ${res.status}`)
      : res;
  } catch (error) {
    // A caller's own cancellation is not a database failure.
    if (init.signal?.aborted) throw error;
    return unavailable(describe(error));
  }
}
