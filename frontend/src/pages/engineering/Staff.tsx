import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import type { StaffList } from "../../engineering/staff";
import { StaffForm } from "../../components/engineering/StaffForm";
import { LoadState, Empty, RoleBadge } from "../../components/engineering/UI";
import { Icon } from "../../components/engineering/Icon";
export default function Staff() {
  const { session } = useAuth();
  return session?.user?.role === "ADMIN" ? (
    <Directory />
  ) : (
    <p role="alert">Administrator access is required to manage staff.</p>
  );
}
function Directory() {
  const [params, setParams] = useSearchParams(),
    navigate = useNavigate();
  const [search, setSearch] = useState(params.get("search") ?? ""),
    [create, setCreate] = useState(false);
  const source = useData<StaffList>(`/staff?${params}`);
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("page");
    value ? next.set(key, value) : next.delete(key);
    setParams(next);
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>People & roles</h1>
          <p>Manage your team and their access.</p>
        </div>
        <button className="primary-button" onClick={() => setCreate(true)}>
          <Icon name="plus" />
          Add staff member
        </button>
      </div>
      <LoadState {...source} retry={source.reload} />
      {source.data && (
        <>
          <div className="mb-6 grid grid-cols-3 gap-3">
            {[
              ["Active staff", source.data.stats.active],
              ["Inactive accounts", source.data.stats.inactive],
              ["Administrators", source.data.stats.admins],
            ].map(([label, n]) => (
              <div className="stat-card" key={label}>
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-3 text-3xl font-semibold text-teal-900">{n}</p>
              </div>
            ))}
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Staff directory</h2>
              </div>
            </div>
            <div className="grid gap-4 border-b border-slate-100 p-5 md:grid-cols-[1fr_180px_180px]">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  filter("search", search);
                }}
              >
                <input
                  className="input min-w-0"
                  type="search"
                  aria-label="Search staff"
                  placeholder="Name, staff number, username…"
                  maxLength={160}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button className="secondary-button">Search</button>
              </form>
              <label className="text-sm font-medium">
                Status
                <select
                  className="input mt-2"
                  value={params.get("status") ?? "ALL"}
                  onChange={(e) => filter("status", e.target.value)}
                >
                  <option value="ALL">All accounts</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </label>
              <label className="text-sm font-medium">
                Role
                <select
                  className="input mt-2"
                  value={params.get("role") ?? ""}
                  onChange={(e) => filter("role", e.target.value)}
                >
                  <option value="">All roles</option>
                  <option value="TECHNICIAN">Technician</option>
                  <option value="SUPERVISOR">Supervisor</option>
                  <option value="MANAGER">Manager</option>
                  <option value="ADMIN">Administrator</option>
                </select>
              </label>
            </div>
            {!source.data.users.length ? (
              <Empty icon="user" title="No staff match these filters">
                Clear the search or add a staff member to get started.
              </Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {source.data.users.map((user) => (
                  <li key={user.id}>
                    <Link
                      to={`/staff/${user.id}`}
                      className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-slate-50 sm:p-6"
                    >
                      <div className="flex min-w-0 items-center gap-4">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
                          <Icon name="user" />
                        </span>
                        <div className="min-w-0">
                          <p className="break-words font-semibold">
                            {user.fullName || user.username}
                          </p>
                          <p className="mt-1 break-words text-sm text-slate-500">
                            {user.staffNumber ? `${user.staffNumber} · ` : ""}
                            {user.fullName && user.fullName !== user.username ? `${user.username} · ` : ""}{user.jobTitle || user.department}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span
                          className={`rounded-full px-3 py-1 ${user.active ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-600"}`}
                        >
                          {user.active ? "Active" : "Inactive"}
                        </span>
                        <RoleBadge role={user.role} />
                        <span className="text-slate-500">
                          {user.phoneNumber ? "SMS login ready" : "Phone number needed"} ·{" "}
                          {user._count?.assignedWorkOrders ?? 0} jobs ·{" "}
                          {user._count?.toolHoldings ?? 0} tools
                        </span>
                        <Icon name="chevron" className="h-4 w-4" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 p-5 text-sm">
              <p>
                {source.data.total} accounts · Page {source.data.page}
              </p>
              <div className="flex gap-3">
                <button
                  className="secondary-button"
                  disabled={source.data.page === 1}
                  onClick={() => {
                    const n = new URLSearchParams(params);
                    n.set("page", String(source.data!.page - 1));
                    setParams(n);
                  }}
                >
                  Previous
                </button>
                <button
                  className="secondary-button"
                  disabled={
                    source.data.page * source.data.limit >= source.data.total
                  }
                  onClick={() => {
                    const n = new URLSearchParams(params);
                    n.set("page", String(source.data!.page + 1));
                    setParams(n);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        </>
      )}
      {create && (
        <StaffForm
          onClose={() => setCreate(false)}
          onSaved={(user) => {
            setCreate(false);
            navigate(`/staff/${user.id}`);
          }}
        />
      )}
    </>
  );
}
