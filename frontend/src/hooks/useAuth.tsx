import { clearSessionDrafts } from "./draftStorage";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api, friendlyError, type Session } from "../services/auth";
type AuthContext = {
  session: Session | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};
const Context = createContext<AuthContext | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function refresh() {
    try {
      const next = await api<Session>("/session");
      if (!next.user) clearSessionDrafts();
      setSession(next);
      setError("");
    } catch (error) {
      setSession(null);
      setError(friendlyError(error));
    } finally {
      setLoading(false);
    }
  }
  async function logout() {
    await api("/logout", {});
    clearSessionDrafts();
    setSession((previous) => ({
      user: null,
      cardNumberTestMode: previous?.cardNumberTestMode,
      cardNumberLoginEnabled: previous?.cardNumberLoginEnabled,
    }));
  }
  useEffect(() => {
    void refresh();
    const expired = () => {
      void refresh();
    };
    window.addEventListener("session-expired", expired);
    return () => window.removeEventListener("session-expired", expired);
  }, []);
  useEffect(() => {
    if (!session?.expiresAt) return;
    const timer = window.setTimeout(
      () => {
        void refresh();
      },
      Math.max(0, new Date(session.expiresAt).getTime() - Date.now()) + 50,
    );
    return () => window.clearTimeout(timer);
  }, [session?.expiresAt]);
  return (
    <Context.Provider value={{ session, loading, error, refresh, logout }}>
      {children}
    </Context.Provider>
  );
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("AuthProvider is required");
  return value;
}
