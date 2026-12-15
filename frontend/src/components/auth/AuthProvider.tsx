"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApiError, getMe } from "@/lib/api";
import type { Me } from "@/lib/api";
import { mapSupabaseAuthError } from "@/lib/authErrors";
import { buildOAuthCallbackUrl } from "@/lib/authRedirect";
import { getSupabase } from "@/lib/supabase";
import { LoginPromptDialog } from "@/components/feedback/LoginPromptDialog";

export type AuthStatus = "loading" | "authenticated" | "guest";

export interface RunWithAuthOptions {
  promptReason?: string;
  nextPath?: string;
}

interface LoginPromptState {
  open: boolean;
  reason: string;
  nextPath: string;
}

export interface SignUpWithEmailParams {
  email: string;
  password: string;
  displayName?: string;
  nextPath?: string;
}

export interface SignUpWithEmailResult {
  error: string | null;
  needsEmailConfirmation: boolean;
  alreadyRegisteredHint?: boolean;
}

interface AuthContextValue {
  status: AuthStatus;
  accessToken: string | null;
  me: Me | null;
  signInWithGoogle: (nextPath?: string) => Promise<{ error: string | null }>;
  signInWithEmail: (
    email: string,
    password: string,
  ) => Promise<{ error: string | null }>;
  signUpWithEmail: (
    params: SignUpWithEmailParams,
  ) => Promise<SignUpWithEmailResult>;
  sendMagicLink: (
    email: string,
    nextPath?: string,
  ) => Promise<{ error: string | null }>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<Me | null>;
  runWithAuth: <T>(
    fn: (token: string) => Promise<T>,
    options?: RunWithAuthOptions,
  ) => Promise<T | null>;
  openLoginPrompt: (reason: string, nextPath?: string) => void;
  closeLoginPrompt: () => void;
}

const DEFAULT_PROMPT_REASON =
  "Masuk ke NewsBit untuk menyimpan berita, memantau riwayat baca, dan bertanya ke AI agent.";

const AuthContext = createContext<AuthContextValue | null>(null);

function isAuthTokenError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === "TOKEN_EXPIRED" || err.code === "UNAUTHORIZED")
  );
}

function getSafeSupabaseClient() {
  try {
    return getSupabase();
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() =>
    getSafeSupabaseClient() ? "loading" : "guest",
  );
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loginPrompt, setLoginPrompt] = useState<LoginPromptState>({
    open: false,
    reason: DEFAULT_PROMPT_REASON,
    nextPath: "/",
  });

  const accessTokenRef = useRef<string | null>(null);

  const clearSessionState = useCallback(() => {
    accessTokenRef.current = null;
    setAccessToken(null);
    setMe(null);
    setStatus("guest");
  }, []);

  const refreshSupabaseToken = useCallback(async (): Promise<string | null> => {
    const supabase = getSafeSupabaseClient();
    if (!supabase) {
      return null;
    }
    const { data, error } = await supabase.auth.refreshSession();
    const freshToken = data.session?.access_token ?? null;
    if (error || !freshToken) {
      return null;
    }
    accessTokenRef.current = freshToken;
    setAccessToken(freshToken);
    setStatus("authenticated");
    return freshToken;
  }, []);

  const hydrateMe = useCallback(
    async (token: string): Promise<Me | null> => {
      try {
        const profile = await getMe(token);
        setMe(profile);
        setStatus("authenticated");
        return profile;
      } catch (err: unknown) {
        if (isAuthTokenError(err)) {
          const freshToken = await refreshSupabaseToken();
          if (freshToken) {
            try {
              const profile = await getMe(freshToken);
              setMe(profile);
              setStatus("authenticated");
              return profile;
            } catch (retryErr: unknown) {
              if (isAuthTokenError(retryErr)) {
                const supabase = getSafeSupabaseClient();
                await supabase?.auth.signOut().catch(() => {});
                clearSessionState();
                return null;
              }
            }
          } else {
            const supabase = getSafeSupabaseClient();
            await supabase?.auth.signOut().catch(() => {});
            clearSessionState();
            return null;
          }
        }
        setStatus("authenticated");
        return null;
      }
    },
    [clearSessionState, refreshSupabaseToken],
  );

  useEffect(() => {
    let active = true;
    const supabase = getSafeSupabaseClient();
    if (!supabase) {
      return;
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const token = data.session?.access_token ?? null;
        if (!token) {
          clearSessionState();
          return;
        }
        accessTokenRef.current = token;
        setAccessToken(token);
        setStatus("authenticated");
        void hydrateMe(token);
      })
      .catch(() => {
        if (active) {
          clearSessionState();
        }
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return;
        const token = session?.access_token ?? null;
        if (!token) {
          clearSessionState();
          return;
        }
        const changed = token !== accessTokenRef.current;
        accessTokenRef.current = token;
        setAccessToken(token);
        setStatus("authenticated");
        if (changed) {
          void hydrateMe(token);
        }
      },
    );

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [clearSessionState, hydrateMe]);

  const openLoginPrompt = useCallback((reason: string, nextPath?: string) => {
    const resolvedNext =
      nextPath ??
      (typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : "/");
    setLoginPrompt({
      open: true,
      reason: reason || DEFAULT_PROMPT_REASON,
      nextPath: resolvedNext,
    });
  }, []);

  const closeLoginPrompt = useCallback(() => {
    setLoginPrompt((prev) => ({ ...prev, open: false }));
  }, []);

  const signInWithGoogle = useCallback(
    async (nextPath?: string): Promise<{ error: string | null }> => {
      const supabase = getSafeSupabaseClient();
      if (!supabase) {
        return {
          error:
            "Konfigurasi Supabase belum tersedia. Periksa NEXT_PUBLIC_SUPABASE_URL dan ANON_KEY.",
        };
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const redirectTo = buildOAuthCallbackUrl(origin, nextPath);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        return {
          error: mapSupabaseAuthError(
            error.message,
            "Gagal memulai login Google.",
          ),
        };
      }
      return { error: null };
    },
    [],
  );

  const signInWithEmail = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<{ error: string | null }> => {
      const supabase = getSafeSupabaseClient();
      if (!supabase) {
        return {
          error:
            "Konfigurasi Supabase belum tersedia. Periksa NEXT_PUBLIC_SUPABASE_URL dan ANON_KEY.",
        };
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        return {
          error: mapSupabaseAuthError(
            error.message,
            "Gagal masuk dengan email dan kata sandi.",
          ),
        };
      }
      const token = data.session?.access_token ?? null;
      if (token) {
        accessTokenRef.current = token;
        setAccessToken(token);
        setStatus("authenticated");
        await hydrateMe(token);
      }
      return { error: null };
    },
    [hydrateMe],
  );

  const signUpWithEmail = useCallback(
    async ({
      email,
      password,
      displayName,
      nextPath,
    }: SignUpWithEmailParams): Promise<SignUpWithEmailResult> => {
      const supabase = getSafeSupabaseClient();
      if (!supabase) {
        return {
          error:
            "Konfigurasi Supabase belum tersedia. Periksa NEXT_PUBLIC_SUPABASE_URL dan ANON_KEY.",
          needsEmailConfirmation: false,
        };
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const emailRedirectTo = buildOAuthCallbackUrl(origin, nextPath);
      const trimmedName = displayName?.trim();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo,
          data: trimmedName ? { display_name: trimmedName } : undefined,
        },
      });
      if (error) {
        return {
          error: mapSupabaseAuthError(
            error.message,
            "Gagal membuat akun baru.",
          ),
          needsEmailConfirmation: false,
        };
      }

      const token = data.session?.access_token ?? null;
      if (token) {
        accessTokenRef.current = token;
        setAccessToken(token);
        setStatus("authenticated");
        await hydrateMe(token);
        return { error: null, needsEmailConfirmation: false };
      }

      const alreadyRegisteredHint =
        Array.isArray(data.user?.identities) &&
        data.user.identities.length === 0;

      return {
        error: null,
        needsEmailConfirmation: true,
        alreadyRegisteredHint,
      };
    },
    [hydrateMe],
  );

  const sendMagicLink = useCallback(
    async (
      email: string,
      nextPath?: string,
    ): Promise<{ error: string | null }> => {
      const supabase = getSafeSupabaseClient();
      if (!supabase) {
        return {
          error:
            "Konfigurasi Supabase belum tersedia. Periksa NEXT_PUBLIC_SUPABASE_URL dan ANON_KEY.",
        };
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const emailRedirectTo = buildOAuthCallbackUrl(origin, nextPath);
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo },
      });
      if (error) {
        return {
          error: mapSupabaseAuthError(
            error.message,
            "Gagal mengirim tautan masuk ke email.",
          ),
        };
      }
      return { error: null };
    },
    [],
  );

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ error: string | null }> => {
      const supabase = getSafeSupabaseClient();
      if (!supabase) {
        return {
          error:
            "Konfigurasi Supabase belum tersedia. Periksa NEXT_PUBLIC_SUPABASE_URL dan ANON_KEY.",
        };
      }
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const redirectTo = buildOAuthCallbackUrl(origin, "/auth/reset-password");
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo },
      );
      if (error) {
        return {
          error: mapSupabaseAuthError(
            error.message,
            "Gagal mengirim tautan atur ulang kata sandi.",
          ),
        };
      }
      return { error: null };
    },
    [],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<{ error: string | null }> => {
      const supabase = getSafeSupabaseClient();
      if (!supabase) {
        return {
          error:
            "Konfigurasi Supabase belum tersedia. Periksa NEXT_PUBLIC_SUPABASE_URL dan ANON_KEY.",
        };
      }
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        return {
          error: mapSupabaseAuthError(
            error.message,
            "Gagal memperbarui kata sandi.",
          ),
        };
      }
      return { error: null };
    },
    [],
  );

  const signOut = useCallback(async () => {
    const supabase = getSafeSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    clearSessionState();
  }, [clearSessionState]);

  const refreshMe = useCallback(async (): Promise<Me | null> => {
    const supabase = getSafeSupabaseClient();
    const token =
      accessTokenRef.current ??
      (supabase
        ? ((await supabase.auth.getSession()).data.session?.access_token ??
          null)
        : null);
    if (!token) {
      clearSessionState();
      return null;
    }
    accessTokenRef.current = token;
    setAccessToken(token);
    return hydrateMe(token);
  }, [clearSessionState, hydrateMe]);

  const runWithAuth = useCallback(
    async <T,>(
      fn: (token: string) => Promise<T>,
      options: RunWithAuthOptions = {},
    ): Promise<T | null> => {
      const token = accessTokenRef.current;
      if (!token) {
        openLoginPrompt(
          options.promptReason ?? DEFAULT_PROMPT_REASON,
          options.nextPath,
        );
        return null;
      }

      try {
        return await fn(token);
      } catch (err: unknown) {
        if (!isAuthTokenError(err)) {
          throw err;
        }
        const freshToken = await refreshSupabaseToken();
        if (!freshToken) {
          clearSessionState();
          openLoginPrompt(
            options.promptReason ??
              "Sesi masukmu sudah berakhir. Silakan masuk kembali.",
            options.nextPath,
          );
          return null;
        }
        try {
          return await fn(freshToken);
        } catch (retryErr: unknown) {
          if (isAuthTokenError(retryErr)) {
            const supabase = getSafeSupabaseClient();
            await supabase?.auth.signOut().catch(() => {});
            clearSessionState();
            openLoginPrompt(
              options.promptReason ??
                "Sesi masukmu sudah berakhir. Silakan masuk kembali.",
              options.nextPath,
            );
            return null;
          }
          throw retryErr;
        }
      }
    },
    [clearSessionState, openLoginPrompt, refreshSupabaseToken],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      accessToken,
      me,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendMagicLink,
      requestPasswordReset,
      updatePassword,
      signOut,
      refreshMe,
      runWithAuth,
      openLoginPrompt,
      closeLoginPrompt,
    }),
    [
      status,
      accessToken,
      me,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendMagicLink,
      requestPasswordReset,
      updatePassword,
      signOut,
      refreshMe,
      runWithAuth,
      openLoginPrompt,
      closeLoginPrompt,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <LoginPromptDialog
        open={loginPrompt.open}
        reason={loginPrompt.reason}
        nextPath={loginPrompt.nextPath}
        onClose={closeLoginPrompt}
        onSignIn={signInWithGoogle}
      />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
