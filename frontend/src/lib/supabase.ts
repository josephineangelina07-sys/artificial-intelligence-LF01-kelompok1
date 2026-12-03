import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

/**
 * Supabase client for login in the browser (ADR-0001: auth is Supabase Auth,
 * the backend only verifies the access token). Created on first use so pages
 * that never log in still build without Supabase env vars.
 */
export function getSupabase(): SupabaseClient {
  if (browserClient) {
    return browserClient;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY; copy frontend/.env.example to .env.local",
    );
  }
  browserClient = createClient(url, anonKey);
  return browserClient;
}

/** Current access token to pass to API calls that need login, or null. */
export async function getAccessToken(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.access_token ?? null;
}
