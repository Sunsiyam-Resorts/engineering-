import { OperationsShell } from "./engineering/OperationsShell";
import { useAuth } from "../hooks/useAuth";
export function Shell({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  if (session?.user) return <OperationsShell>{children}</OperationsShell>;
  return <div className="auth-shell">
    <main className="auth-main">{children}</main>
  </div>;
}
