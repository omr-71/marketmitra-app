import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/integrations/supabase/client";
import { deactivateNativeFcmDevice } from "@/lib/native-notifications";
import { syncNativeSurface } from "@/lib/native-surface";

function stripAuthParamsFromWebUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    let mutated = false;

    if (url.hash && /(?:access_token|refresh_token|provider_token|expires_in)=/i.test(url.hash)) {
      url.hash = "";
      mutated = true;
    }

    for (const key of ["code", "state", "error", "error_code", "error_description"]) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        mutated = true;
      }
    }

    if (mutated) {
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  } catch {
    // Ignore history API restrictions
  }
}

type AuthCtx = {
  user: User | null;
  session: Session | null;
  /** True until Supabase finishes restoring its initial session. */
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthCtx>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    try {
      const { data } = supabase.auth.onAuthStateChange((event, next) => {
        if (!active) return;
        if (event === "SIGNED_OUT") {
          syncNativeSurface("auth");
          void deactivateNativeFcmDevice();
        } else if (event === "SIGNED_IN") {
          syncNativeSurface("app");
          stripAuthParamsFromWebUrl();
        }
        setSession(next);
        if (event === "INITIAL_SESSION") {
          if (next?.user) {
            stripAuthParamsFromWebUrl();
          }
          setLoading(false);
        }
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (error) {
      console.error("Unable to initialize authentication", error);
      setLoading(false);
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const signOut = useCallback(async () => {
    await deactivateNativeFcmDevice();
    await supabase.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ user: session?.user ?? null, session, loading, signOut }),
    [session, loading, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
