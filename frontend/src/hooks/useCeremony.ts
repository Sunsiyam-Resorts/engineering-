import { useRef, useState } from "react";
import { friendlyError } from "../services/auth";
export function useCeremony() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const running = useRef(false);
  async function run(
    action: (progress: (text: string) => void) => Promise<void>,
    success: string,
  ) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await action(setProgress);
      setNotice({ kind: "success", text: success });
    } catch (error) {
      setNotice({ kind: "error", text: friendlyError(error) });
    } finally {
      running.current = false;
      setBusy(false);
      setProgress("");
    }
  }
  return { busy, progress, notice, run, clearNotice: () => setNotice(null) };
}
