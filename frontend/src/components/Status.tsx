export function Status({
  busy,
  progress,
  notice,
}: {
  busy: boolean;
  progress: string;
  notice: { kind: "success" | "error"; text: string } | null;
}) {
  return (
    <div aria-live="polite" aria-atomic="true">
      {busy && (
        <p className="mt-5 flex items-center gap-3 text-sm text-teal-800">
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-teal-200 border-t-teal-800"
            aria-hidden="true"
          />
          {progress}
        </p>
      )}
      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`mt-5 rounded-xl p-4 text-sm ${notice.kind === "error" ? "bg-red-50 text-red-800" : "bg-teal-50 text-teal-900"}`}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}
