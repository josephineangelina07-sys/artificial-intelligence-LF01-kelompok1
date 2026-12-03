import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface VerifiedAuthUser {
  id: string;
  email: string;
  displayName: string | null;
}

export type AuthVerifyResult =
  | { ok: true; user: VerifiedAuthUser }
  | { ok: false; reason: "invalid" | "expired" };

export interface AuthVerifier {
  verifyToken(token: string): Promise<AuthVerifyResult>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractDisplayName(
  metadata: Record<string, unknown> | undefined,
): string | null {
  if (!metadata) {
    return null;
  }

  for (const key of ["display_name", "full_name", "name"] as const) {
    const value = metadata[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return null;
}

function isExpiredAuthError(error: {
  code?: string;
  message: string;
}): boolean {
  return error.code === "jwt_expired" || /expired/i.test(error.message);
}

export function createSupabaseAuthVerifier(
  supabaseUrl: string,
  supabaseKey: string,
): AuthVerifier {
  const client: SupabaseClient = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      const { data, error } = await client.auth.getUser(token);

      if (error) {
        if (
          error.name === "AuthRetryableFetchError" ||
          (typeof error.status === "number" && error.status >= 500)
        ) {
          throw error;
        }

        if (isExpiredAuthError(error)) {
          return { ok: false, reason: "expired" };
        }

        return { ok: false, reason: "invalid" };
      }

      const user = data.user;
      if (
        !user ||
        !UUID_REGEX.test(user.id) ||
        typeof user.email !== "string" ||
        user.email.trim().length === 0
      ) {
        return { ok: false, reason: "invalid" };
      }

      return {
        ok: true,
        user: {
          id: user.id,
          email: user.email,
          displayName: extractDisplayName(
            user.user_metadata as Record<string, unknown> | undefined,
          ),
        },
      };
    },
  };
}

export function createDefaultAuthVerifier(): AuthVerifier {
  let cached: AuthVerifier | null = null;

  return {
    async verifyToken(token: string): Promise<AuthVerifyResult> {
      if (!cached) {
        const supabaseUrl = process.env["SUPABASE_URL"];
        const supabaseAnonKey = process.env["SUPABASE_ANON_KEY"];
        if (!supabaseUrl || !supabaseAnonKey) {
          throw new Error(
            "Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables",
          );
        }
        cached = createSupabaseAuthVerifier(supabaseUrl, supabaseAnonKey);
      }

      return cached.verifyToken(token);
    },
  };
}
