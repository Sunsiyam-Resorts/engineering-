import { useEffect, useRef, useState } from "react";
import { useAuth } from "./useAuth";
import { clearSessionDrafts } from "./draftStorage";
export { clearSessionDrafts };
const prefix = "engineering:draft:";
export function useDraft<T>(
  record: string,
  version: string,
  values: T,
  restore: (value: T) => void,
  enabled = true,
) {
  const { session } = useAuth();
  const key =
    prefix + session?.user?.id + ":" + session?.expiresAt + ":" + record;
  const mounted = useRef(false),
    savedSignature = useRef(""),
    ignored = useRef(""),
    skipFirstSave = useRef(false),
    baseline = useRef(JSON.stringify(values)),
    initial = useRef(values);
  const [status, setStatus] = useState(""),
    [restored, setRestored] = useState(false);
  const signature = JSON.stringify(values);
  useEffect(() => {
    if (!enabled) return;
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const draft = JSON.parse(raw);
        if (
          draft.version === version &&
          draft.value &&
          Date.now() - draft.savedAt < 86400000
        ) {
          savedSignature.current = JSON.stringify(draft.value);
          skipFirstSave.current = true;
          restore(draft.value as T);
          setRestored(true);
          setStatus("Draft restored. Save the form to record these changes.");
        } else sessionStorage.removeItem(key);
      }
    } catch {
      setStatus("Draft saving is unavailable in this browser.");
    }
    mounted.current = true;
    // A draft belongs to this mounted form and source version, not every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version, enabled]);
  useEffect(() => {
    if (!enabled) return;
    if (skipFirstSave.current) {
      skipFirstSave.current = false;
      return;
    }
    if (!mounted.current || ignored.current === signature) return;
    if (savedSignature.current === signature) return;
    try {
      if (signature === baseline.current) {
        sessionStorage.removeItem(key);
        setStatus("");
        return;
      }
      sessionStorage.setItem(
        key,
        JSON.stringify({ version, value: values, savedAt: Date.now() }),
      );
      savedSignature.current = signature;
      setStatus("Draft saved on this browser for your current sign-in.");
    } catch {
      setStatus(
        "Draft could not be saved. Keep this page open until you save.",
      );
    }
  }, [key, version, signature, enabled]);
  function clear() {
    try {
      sessionStorage.removeItem(key);
    } catch {}
    ignored.current = signature;
    setStatus("");
    setRestored(false);
  }
  function discard() {
    clear();
    ignored.current = "";
    restore(initial.current);
    savedSignature.current = "";
  }
  return { status, restored, clear, discard };
}
