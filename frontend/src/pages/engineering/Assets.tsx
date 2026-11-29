import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import { engineeringApi } from "../../engineering/api";
import type { Asset, AssetsData } from "../../engineering/assets";
import { Dialog, LoadState, Empty } from "../../components/engineering/UI";
import { Status } from "../../components/Status";
export function AssetForm({
  asset,
  onClose,
  onSaved,
}: {
  asset?: Asset;
  onClose: () => void;
  onSaved: () => void;
}) {
  const state = useCeremony();
  const [values, setValues] = useState({
    assetTag: asset?.assetTag ?? "",
    name: asset?.name ?? "",
    location: asset?.location ?? "",
    department: asset?.department ?? "",
    manufacturer: asset?.manufacturer ?? "",
    model: asset?.model ?? "",
    serialNumber: asset?.serialNumber ?? "",
    active: asset?.active ?? true,
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    void state.run(async () => {
      const { assetTag, ...rest } = values;
      await engineeringApi(
        asset ? `/assets/${asset.id}` : "/assets",
        asset ? "PATCH" : "POST",
        asset
          ? { ...rest, expectedUpdatedAt: asset.updatedAt }
          : { ...rest, assetTag },
      );
      onSaved();
    }, "Asset saved.");
  }
  return (
    <Dialog
      title={asset ? "Edit asset" : "Register asset"}
      busy={state.busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={state.busy} className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["assetTag", "Permanent asset ID"],
              ["name", "Equipment name"],
              ["location", "Location / room"],
              ["department", "Operating department"],
              ["manufacturer", "Manufacturer"],
              ["model", "Model"],
              ["serialNumber", "Serial number"],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label className="label" htmlFor={key}>
                {label}
              </label>
              <input
                id={key}
                className="input"
                value={values[key]}
                required={key === "assetTag" || key === "name"}
                readOnly={key === "assetTag" && !!asset}
                maxLength={key === "assetTag" ? 40 : 160}
                onChange={(e) =>
                  setValues({
                    ...values,
                    [key]:
                      key === "assetTag"
                        ? e.target.value.toUpperCase()
                        : e.target.value,
                  })
                }
              />
            </div>
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.active}
              onChange={(e) =>
                setValues({ ...values, active: e.target.checked })
              }
            />
            Active / in service
          </label>
        </fieldset>
        <p className="mt-4 text-sm text-slate-500">
          Use a unique permanent ID (letters, numbers, dash, dot, slash or
          underscore). Inactive assets keep their history and cannot be selected
          for new jobs.
        </p>
        <Status {...state} />
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={state.busy}
          >
            Cancel
          </button>
          <button className="primary-button" disabled={state.busy}>
            Save asset
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export default function Assets() {
  const { session } = useAuth();
  const admin = session?.user?.role === "ADMIN";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Asset | "new" | null>(null);
  const source = useData<AssetsData>(
    `/assets?search=${encodeURIComponent(query)}&page=${page}`,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Asset register</h1>
          <p>Equipment, locations and maintenance history.</p>
        </div>
        {admin && (
          <button className="primary-button" onClick={() => setEditing("new")}>
            Register asset
          </button>
        )}
      </div>
      <section className="panel">
        <form
          className="flex gap-3 border-b border-slate-100 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search);
            setPage(1);
          }}
        >
          <input
            aria-label="Search assets"
            className="input"
            type="search"
            maxLength={160}
            placeholder="Search asset ID, name, location or serial"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button className="secondary-button">Search</button>
        </form>
        <div className="px-5">
          <LoadState {...source} retry={source.reload} />
        </div>
        {source.data && !source.loading && !source.error && (
          <>
            {!source.data.assets.length ? (
              <Empty icon="maintenance" title="No assets found">
                Register your equipment before linking maintenance plans and
                work orders.
              </Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {source.data.assets.map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-start justify-between gap-4 p-6"
                  >
                    <div className="min-w-0 break-words">
                      <p className="font-mono text-sm font-semibold text-teal-700">
                        {a.assetTag} · {a.active ? "Active" : "Inactive"}
                      </p>
                      <h2 className="mt-1 text-lg font-semibold">
                        <Link
                          className="hover:text-teal-700"
                          to={`/assets/${a.id}`}
                        >
                          {a.name}
                        </Link>
                      </h2>
                      <p className="mt-2 text-sm text-slate-500">
                        {[a.location, a.department]
                          .filter(Boolean)
                          .join(" · ") || "Location not recorded"}
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        {[
                          a.manufacturer,
                          a.model,
                          a.serialNumber && `S/N ${a.serialNumber}`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Equipment details not recorded"}
                      </p>
                      <p className="mt-2 text-sm text-slate-500">
                        {a._count?.workOrders ?? 0} work orders ·{" "}
                        {a._count?.plans ?? 0} maintenance plans
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Link className="secondary-button" to={`/assets/${a.id}`}>
                        Open asset
                      </Link>
                      {admin && (
                        <button
                          className="secondary-button"
                          onClick={() => setEditing(a)}
                        >
                          Edit asset
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5 text-sm">
              <p>
                {source.data.total} assets · Page {page} of{" "}
                {Math.max(1, Math.ceil(source.data.total / 50))}
              </p>
              <div className="flex gap-3">
                <button
                  className="secondary-button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <button
                  className="secondary-button"
                  disabled={page * 50 >= source.data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {editing && (
        <AssetForm
          asset={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            source.reload();
          }}
        />
      )}
    </>
  );
}
