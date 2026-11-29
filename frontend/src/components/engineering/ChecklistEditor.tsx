import { Icon } from "./Icon";
export type DraftCheck = {
  key: string;
  label: string;
  required: boolean;
  section: string;
  readingUnit: string;
};
export const newCheck = (
  label = "",
  required = true,
  readingUnit = "",
  section = "",
): DraftCheck => ({
  key: crypto.randomUUID(),
  label,
  required,
  readingUnit,
  section,
});
export function ChecklistEditor({
  items,
  onChange,
  disabled = false,
}: {
  items: DraftCheck[];
  onChange: (items: DraftCheck[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="mt-6">
      <legend className="mb-3 text-sm font-semibold">
        Checklist items{" "}
        <span className="font-normal text-slate-400">({items.length}/50)</span>
      </legend>
      <div className="space-y-3">
        {items.map((item, index) => (
          <div
            key={item.key}
            className="rounded-xl border border-slate-200 bg-slate-50 p-3"
          >
            <div className="flex items-center gap-2">
              <input
                aria-label={`Checklist item ${index + 1}`}
                className="input bg-white"
                placeholder="Describe the check to perform"
                value={item.label}
                required
                maxLength={300}
                disabled={disabled}
                onChange={(event) =>
                  onChange(
                    items.map((row) =>
                      row.key === item.key
                        ? { ...row, label: event.target.value }
                        : row,
                    ),
                  )
                }
              />
              <button
                className="icon-button shrink-0 text-slate-400 hover:text-red-700"
                type="button"
                aria-label={`Remove checklist item ${index + 1}`}
                disabled={disabled}
                onClick={() =>
                  onChange(items.filter((row) => row.key !== item.key))
                }
              >
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-3 block text-sm text-slate-600">
              Section (optional)
              <input
                className="input mt-1"
                aria-label={`Section for item ${index + 1}`}
                maxLength={80}
                value={item.section}
                placeholder="e.g. Electrical or Safety"
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    items.map((row) =>
                      row.key === item.key
                        ? { ...row, section: e.target.value }
                        : row,
                    ),
                  )
                }
              />
            </label>
            <label className="mt-3 block text-sm text-slate-600">
              Reading unit (optional)
              <input
                className="input mt-1 bg-white"
                aria-label={`Reading unit for item ${index + 1}`}
                placeholder="e.g. °C, V, bar, hours"
                maxLength={30}
                value={item.readingUnit}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    items.map((row) =>
                      row.key === item.key
                        ? { ...row, readingUnit: e.target.value }
                        : row,
                    ),
                  )
                }
              />
            </label>
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={item.required}
                disabled={disabled}
                onChange={(event) =>
                  onChange(
                    items.map((row) =>
                      row.key === item.key
                        ? { ...row, required: event.target.checked }
                        : row,
                    ),
                  )
                }
              />
              Required before completion
            </label>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="secondary-button mt-3 text-sm"
        disabled={disabled || items.length >= 50}
        onClick={() => onChange([...items, newCheck()])}
      >
        <Icon name="plus" className="h-4 w-4" />
        Add checklist item
      </button>
    </fieldset>
  );
}
