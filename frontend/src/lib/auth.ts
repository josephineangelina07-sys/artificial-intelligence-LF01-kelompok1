"use client";

import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { getSupabase } from "./supabase";

export type AuthState =
  | { status: "loading" }
  /** Supabase env vars are missing, so login is off; public pages still work. */
  | { status: "unavailable"; reason: string }
  | { status: "signed-out" }
  | { status: "signed-in"; session: Session };

const LOADING: AuthState = { status: "loading" };

let state: AuthState = LOADING;
let started = false;
const listeners = new Set<() => void>();

function setState(next: AuthState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function start() {
  if (started) {
    return;
  }
  started = true;
  try {
    getSupabase().auth.onAuthStateChange((_event, session) => {
      setState(
        session ? { status: "signed-in", session } : { status: "signed-out" },
      );
    });
  } catch (err) {
    setState({
      status: "unavailable",
      reason: err instanceof Error ? err.message : String(err),
    });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
  };
}

/** Current Supabase login state, shared by every component. */
export function useAuth(): AuthState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => LOADING,
  );
}

/** Access token for API calls, or null when signed out. */
export function tokenOf(auth: AuthState): string | null {
  return auth.status === "signed-in" ? auth.session.access_token : null;
}

/** A key that changes when the user signs in or out; for refetching. */
export function authKey(auth: AuthState): string | null {
  if (auth.status === "loading") {
    return null;
  }
  return auth.status === "signed-in" ? `u:${auth.session.user.id}` : "guest";
}
