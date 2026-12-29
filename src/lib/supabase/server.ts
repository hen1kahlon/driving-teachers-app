import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

const PAGE_WAIT_MS = 25_000;
/** A page that waits for the database ends with an error and a "try again" button, and not with an endless wait. Files have no limit here. */
const limited: typeof fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (init?.signal || !url.includes("/rest/v1/")) return fetch(input, init);
  return fetch(input, { ...init, signal: AbortSignal.timeout(PAGE_WAIT_MS) });
};

/** Client acting as the signed-in user. Row Level Security applies. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { fetch: limited },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component; the proxy refreshes the session instead.
          }
        },
      },
    },
  );
}

/**
 * Server-only client with the secret key. Bypasses Row Level Security, so it is
 * used for one thing only: reading and writing the wrapped key of the teacher
 * who is signed in (see teacher-secrets.ts). Never pass a user-supplied id here.
 */
export function createServiceClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
