import { useState } from "react";
import { useData } from "../../engineering/useData";
import type { AssetsData } from "../../engineering/assets";
export function AssetPicker({
  id,
  value,
  label,
  onChange,
  required = false,
}: {
  required?: boolean;
  id: string;
  value: string;
  label: string;
  onChange: (id: string, label: string) => void;
}) {
  const [search, setSearch] = useState("");
  const source = useData<AssetsData>(
    "/assets?active=true&search=" + encodeURIComponent(search),
  );
  return (
    <div className="space-y-2">
      <label className="label" htmlFor={id}>
        Registered asset
      </label>
      <input
        aria-label="Find registered asset"
        type="search"
        className="input"
        maxLength={160}
        placeholder="Search tag, equipment or location"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <select
        id={id}
        required={required}
        className="input"
        value={value}
        onChange={(e) => {
          const asset = source.data?.assets.find(
            (a) => a.id === e.target.value,
          );
          onChange(
            e.target.value,
            asset ? `${asset.assetTag} · ${asset.name}` : label,
          );
        }}
      >
        <option value="">{required ? "Choose a registered asset" : "Unlinked equipment / location"}</option>
        {value && !source.data?.assets.some((a) => a.id === value) && (
          <option value={value}>{label} (current selection)</option>
        )}
        {source.data?.assets.map((a) => (
          <option key={a.id} value={a.id}>
            {a.assetTag} · {a.name} {a.location ? `· ${a.location}` : ""}
          </option>
        ))}
      </select>
      {source.loading && (
        <p role="status" className="text-sm text-slate-500">
          Finding assets…
        </p>
      )}
      {source.error && (
        <p role="alert" className="text-sm text-red-700">
          {source.error}
        </p>
      )}
      <p className="text-sm text-slate-500">
        {required ? "Select an active registered asset." : "Search to find an asset. Existing equipment names can stay unlinked until the register is ready."}
      </p>
    </div>
  );
}
