import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { telegram } from "./telegram";

type AuthState =
  { kind: "checking" } | { kind: "signedIn" } | { kind: "signedOut"; error?: string };

interface Auth {
  state: AuthState;
  signIn: (
    body: { initData: string } | { widget: Record<string, unknown> } | "dev",
  ) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ kind: "checking" });

  const signIn: Auth["signIn"] = useCallback(async (body) => {
    try {
      if (body === "dev") await api("/auth/dev", { method: "POST" });
      else await api("/auth/telegram", { method: "POST", body: JSON.stringify(body) });
      setState({ kind: "signedIn" });
    } catch (error) {
      setState({
        kind: "signedOut",
        error: error instanceof Error ? error.message : "Sign-in failed.",
      });
    }
  }, []);

  const signOut = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    setState({ kind: "signedOut" });
  }, []);

  useEffect(() => {
    // A saved session, or Telegram's launch data, signs the owner in without a screen.
    api("/me")
      .then(() => {
        setState({ kind: "signedIn" });
      })
      .catch((error: unknown) => {
        const initData = telegram()?.initData;
        if (error instanceof ApiError && error.status === 401 && initData) {
          void signIn({ initData });
          return;
        }
        setState({
          kind: "signedOut",
          ...(error instanceof ApiError && error.status !== 401 ? { error: error.message } : {}),
        });
      });
  }, [signIn]);

  return <AuthContext value={{ state, signIn, signOut }}>{children}</AuthContext>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth needs an AuthProvider");
  return auth;
}
