import { useAuth } from "../../hooks/useAuth";
import { useState } from "react";
import { useData } from "../../engineering/useData";
import type { Staff, StaffList } from "../../engineering/staff";
export function StaffPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
}) {
  const { session } = useAuth();
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState("");
  const source = useData<StaffList>(
      `/staff?status=ACTIVE&search=${encodeURIComponent(query)}`,
    ),
    current = useData<Staff>(`/staff/${value || session!.user!.id}`);
  const extra =
    value && current.data && !source.data?.users.some((u) => u.id === value)
      ? current.data
      : null;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          className="input min-w-0"
          aria-label="Find staff for card enrollment"
          placeholder="Find staff by name or number"
          maxLength={160}
          value={search}
          disabled={disabled}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          className="secondary-button"
          disabled={disabled}
          onClick={() => setQuery(search)}
        >
          Find
        </button>
      </div>
      <label className="label" htmlFor="enrollmentStaff">
        Staff member
      </label>
      <select
        id="enrollmentStaff"
        className="input"
        required
        value={value}
        disabled={disabled || source.loading}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Choose an active staff member</option>
        {extra && (
          <option value={extra.id} disabled={!extra.active}>
            {extra.fullName || extra.username}
            {extra.fullName && extra.fullName !== extra.username ? ` (${extra.username})` : ""}
            {!extra.active ? " — inactive" : ""}
          </option>
        )}
        {source.data?.users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.fullName || user.username}
            {user.staffNumber ? ` · ${user.staffNumber}` : ""}
            {user.fullName && user.fullName !== user.username ? ` (${user.username})` : ""}
          </option>
        ))}
      </select>
      {(source.error || current.error) && (
        <p role="alert" className="text-sm text-red-700">
          {source.error || current.error}
        </p>
      )}
      {current.data && !current.data.active && (
        <p className="text-sm text-amber-900">
          This account is inactive. Reactivate it in People & roles before
          enrolling a card.
        </p>
      )}
      <p className="text-xs text-slate-500">
        Search by name or staff number to find another person.
      </p>
    </div>
  );
}
