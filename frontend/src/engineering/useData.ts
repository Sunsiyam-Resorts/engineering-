import { useCallback, useEffect, useState } from "react";
import { engineeringApi } from "./api";
export function useData<T>(path: string) {
  const [stored, setStored] = useState<{ path: string; value: T } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void engineeringApi<T>(path, "GET", undefined, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        setStored({ path, value });
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setError(
          error instanceof Error ? error.message : "Unable to load records.",
        );
        setLoading(false);
      });
    return () => controller.abort();
  }, [path, revision]);
  return {
    data: stored?.path === path ? stored.value : null,
    loading: loading || (!error && stored?.path !== path),
    error,
    reload,
  };
}
