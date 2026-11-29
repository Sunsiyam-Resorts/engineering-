import { useDraft } from "../../hooks/useDraft";
import { useState, type FormEvent, type ReactNode } from "react";
import { useCeremony } from "../../hooks/useCeremony";
import {
  timestampLabel,
  type Check,
  type ItemResult,
  type InspectionResult,
} from "../../engineering/api";
import { Status } from "../Status";
const actions = {
  INSPECTED: "Inspected",
  CLEANED: "Cleaned",
  LUBRICATED: "Lubricated",
  ADJUSTED: "Adjusted",
  REPAIRED: "Repaired",
  REPLACED: "Replaced",
};
export function InspectionRow({
  item,
  disabled,
  onSave,
  timeZone,
  children,
}: {
  item: Check;
  children?: ReactNode;
  disabled: boolean;
  timeZone?: string;
  onSave: (body: ItemResult) => Promise<void>;
}) {
  const [result, setResult] = useState(item.result ?? "");
  const [note, setNote] = useState(item.note);
  const [reading, setReading] = useState(item.reading?.toString() ?? "");
  const [performed, setPerformed] = useState(item.actions);
  const state = useCeremony();
  const draft = useDraft(
    `check:${item.id}`,
    JSON.stringify([
      item.checkedAt,
      item.note,
      item.result,
      item.reading,
      item.actions,
    ]),
    { result, note, reading, performed },
    (value) => {
      setResult(value.result);
      setNote(value.note);
      setReading(value.reading);
      setPerformed(value.performed);
    },
    !disabled,
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    void state.run(async () => {
      await onSave({
        result: (result || null) as InspectionResult | null,
        note,
        reading: reading === "" ? null : Number(reading),
        actions: performed,
      });
      draft.clear();
    }, "Inspection result saved.");
  }
  if (disabled)
    return (
      <li
        id={`check-${item.id}`}
        className="scroll-mt-24 border-b border-slate-100 p-6 last:border-0"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="font-semibold">
            {item.label}{" "}
            {item.required && (
              <span className="ml-2 text-sm font-normal text-slate-500">
                Required
              </span>
            )}
          </h3>
          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${item.result === "DEFECT" ? "bg-amber-50 text-amber-900" : item.result === "OK" ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-600"}`}
          >
            {item.result === "OK"
              ? "OK"
              : item.result === "DEFECT"
                ? "Defect found"
                : item.result === "NA"
                  ? "Not applicable"
                  : "Not recorded"}
          </span>
        </div>
        {item.reading !== null && (
          <p className="mt-3 text-lg font-semibold">
            {item.reading}{" "}
            <span className="text-sm font-normal text-slate-500">
              {item.readingUnit}
            </span>
          </p>
        )}
        {!!item.actions.length && (
          <p className="mt-3 text-sm text-slate-600">
            Actions:{" "}
            {item.actions
              .map((a) => actions[a as keyof typeof actions])
              .join(", ")}
          </p>
        )}
        {item.note && (
          <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            {item.note}
          </p>
        )}
        {item.checkedBy && (
          <p className="mt-3 text-sm text-teal-700">
            Recorded by {item.checkedBy.username} ·{" "}
            {timestampLabel(item.checkedAt, timeZone, true)}
          </p>
        )}
        {item.result === "DEFECT" && (
          <p className="mt-3 text-sm text-amber-800">
            Defect recorded. Completion does not confirm equipment fitness;
            record follow-up work where needed.
          </p>
        )}
        {children}
      </li>
    );
  return (
    <li
      id={`check-${item.id}`}
      className="scroll-mt-24 border-b border-slate-100 p-6 last:border-0"
    >
      <form onSubmit={submit}>
        <h3 className="font-semibold">
          {item.label}{" "}
          {item.required && (
            <span className="ml-2 text-sm font-normal text-slate-500">
              Required
            </span>
          )}
        </h3>
        <fieldset disabled={disabled || state.busy} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="block text-sm font-medium">
              <p>Inspection result</p>
              <div
                className="mt-2 flex flex-wrap gap-2"
                role="group"
                aria-label={`Result for ${item.label}`}
              >
                {[
                  ["OK", "OK"],
                  ["DEFECT", "Defect"],
                  ["NA", "N/A"],
                ].map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={result === value}
                    className={
                      result === value
                        ? "primary-button min-h-11"
                        : "secondary-button min-h-11"
                    }
                    onClick={() => setResult(value as InspectionResult)}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  className="secondary-button min-h-11"
                  onClick={() => setResult("")}
                >
                  Clear result
                </button>
              </div>
            </div>
            {item.readingUnit && (
              <label className="block text-sm font-medium">
                Reading ({item.readingUnit})
                <input
                  aria-label={`Reading for ${item.label} (${item.readingUnit})`}
                  type="number"
                  step="any"
                  min={-1e12}
                  max={1e12}
                  className="input mt-1"
                  value={reading}
                  required={!!result && result !== "NA"}
                  onChange={(e) => setReading(e.target.value)}
                />
              </label>
            )}
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">
              Actions performed
            </legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {Object.entries(actions).map(([value, label]) => (
                <label className="flex items-center gap-2 text-sm" key={value}>
                  <input
                    type="checkbox"
                    checked={performed.includes(value)}
                    onChange={(e) =>
                      setPerformed(
                        e.target.checked
                          ? [...performed, value]
                          : performed.filter((a) => a !== value),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">
            Findings / reason{" "}
            {(result === "DEFECT" || result === "NA") && "(required)"}
            <textarea
              aria-label={`Findings for ${item.label}`}
              className="input mt-1 min-h-20"
              maxLength={2000}
              required={result === "DEFECT" || result === "NA"}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {!disabled && (
            <button className="secondary-button" disabled={state.busy}>
              Save result
            </button>
          )}
        </fieldset>
        {item.checkedBy && (
          <p className="mt-3 text-sm text-teal-700">
            Recorded by {item.checkedBy.username} ·{" "}
            {timestampLabel(item.checkedAt, timeZone, true)}
          </p>
        )}
        {item.result === "DEFECT" && (
          <p className="mt-3 text-sm text-amber-800">
            Defect recorded. Job completion does not confirm the equipment is
            safe or repaired. Record any follow-up in a work order.
          </p>
        )}
        {draft.status && (
          <p role="status" className="mt-3 text-sm text-slate-500">
            {draft.status}{" "}
            <button
              type="button"
              className="ml-2 underline"
              onClick={draft.discard}
            >
              Discard draft
            </button>
          </p>
        )}
        <Status {...state} />
      </form>
      {children}
    </li>
  );
}
