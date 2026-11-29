import { roleLabel } from "../../authorization";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  timestampLabel,
  workNumber,
  dateLabel,
} from "../../engineering/api";
import type { StaffDetail as StaffRecord } from "../../engineering/staff";
import { StaffForm } from "../../components/engineering/StaffForm";
import { LoadState, Dialog, RoleBadge } from "../../components/engineering/UI";
import { Icon } from "../../components/engineering/Icon";
import { Status } from "../../components/Status";
export default function StaffDetail() {
  const { session } = useAuth();
  return session?.user?.role === "ADMIN" ? (
    <Profile />
  ) : (
    <p role="alert">Administrator access is required to manage staff.</p>
  );
}
function Profile() {
  const { id } = useParams(),
    { refresh } = useAuth(),
    action = useCeremony(),
    source = useData<StaffRecord>(`/staff/${id}`);
  const [edit, setEdit] = useState(false),
    [end, setEnd] = useState(false);
  const staff = source.data;
  return (
    <>
      <Link
        className="mb-6 inline-block text-sm font-medium text-teal-700 hover:underline"
        to="/staff"
      >
        Back to staff directory
      </Link>
      <LoadState {...source} retry={source.reload} />
      {staff && !source.error && (
        <>
          <div className="page-heading">
            <div>
              {staff.staffNumber && <p className="eyebrow">{staff.staffNumber}</p>}
              <h1>{staff.fullName || staff.username}</h1>
              <p>
                {staff.jobTitle ? `${staff.jobTitle} · ` : ""}{staff.department} ·{" "}
                {staff.active ? "Active" : "Inactive"}
              </p>
              <div className="mt-3"><RoleBadge role={staff.role} /></div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                className="secondary-button"
                onClick={() => setEdit(true)}
              >
                <Icon name="edit" className="h-4 w-4" />Edit account
              </button>
              {staff.active && (
                <Link
                  className="primary-button"
                  to={`/credentials?userId=${staff.id}`}
                >
                  <Icon name="card" className="h-4 w-4" />Manage cards
                </Link>
              )}
            </div>
          </div>
          <Status {...action} />
          {!staff.active && (
            <aside className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
              This account cannot sign in. Work assignments, tools and history
              stay linked. Review outstanding duties below before reassigning
              them.
            </aside>
          )}
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Active cards", staff._count?.credentials ?? 0],
              ["Open assigned jobs", staff._count?.assignedWorkOrders ?? 0],
              ["Tools still held", staff._count?.toolHoldings ?? 0],
              ["Active sessions", staff.activeSessions],
            ].map(([label, n]) => (
              <div className="stat-card" key={label}>
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-3 text-3xl font-semibold text-teal-900">{n}</p>
              </div>
            ))}
          </div>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <section className="panel">
              <div className="panel-heading">
                <h2>Profile & access</h2>
              </div>
              <dl className="grid gap-4 p-6 text-sm">
                {[
                  ["Username", staff.username],
                  ["Staff number", staff.staffNumber || "Not set"],
                  ["Email", staff.email || "Not set"],
                  ["Role", roleLabel(staff.role)],
                  ["Created", timestampLabel(staff.createdAt, staff.timeZone)],
                  ["Updated", timestampLabel(staff.updatedAt, staff.timeZone)],
                ].map(([label, value]) => (
                  <div
                    className="flex flex-wrap justify-between gap-2"
                    key={label}
                  >
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="break-all font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="border-t border-slate-100 p-6">
                <p className="mb-4 text-sm text-slate-600">
                  Sign out this account on all devices.
                </p>
                <button
                  className="secondary-button"
                  onClick={() => setEnd(true)}
                >
                  End all sessions
                </button>
                <Link className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-teal-800 hover:underline" to="/administration/notifications?channel=whatsapp"><Icon name="message" className="h-4 w-4" />Manage WhatsApp contacts</Link>
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Registered cards</h2>
                  <p>Up to 100 recent cards. Revoked cards stay in history.</p>
                </div>
              </div>
              <ul className="divide-y divide-slate-100">
                {staff.credentials.map((card) => (
                  <li className="p-6" key={card.id}>
                    <div className="flex flex-wrap justify-between gap-3">
                      <p className="font-semibold">{card.label}</p>
                      <span className="text-sm text-slate-500">
                        {card.revokedAt
                          ? "Revoked"
                          : staff.active
                            ? "Active"
                            : "Account inactive"}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-500">
                      {card.kind === "CARD_NUMBER_TEST"
                        ? "Reader card"
                        : "FIDO2 card"}{" "}
                      · Registered{" "}
                      {timestampLabel(card.createdAt, staff.timeZone)}
                    </p>
                  </li>
                ))}
              </ul>
              {!staff.credentials.length && (
                <p className="p-6 text-sm text-slate-500">
                  No card enrolled yet. Enroll a card before this staff member
                  can sign in.
                </p>
              )}
              <div className="border-t border-slate-100 p-6">
                <Link
                  className="secondary-button"
                  to={`/credentials?userId=${staff.id}`}
                >
                  Open card management
                </Link>
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Outstanding work</h2>
                  <p>
                    Latest 10 active assigned jobs. Reassign work through each
                    job.
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-slate-100">
                {staff.assignedWorkOrders.map((job) => (
                  <li className="p-5" key={job.id}>
                    <Link
                      className="font-medium text-teal-800"
                      to={`/work-orders/${job.id}`}
                    >
                      {workNumber(job.number)} · {job.title}
                    </Link>
                  </li>
                ))}
              </ul>
              {!staff.assignedWorkOrders.length && (
                <p className="p-6 text-sm text-slate-500">
                  No active assigned jobs.
                </p>
              )}
              <div className="border-t border-slate-100 p-6">
                <Link
                  className="text-sm font-medium text-teal-800"
                  to={`/work-orders?assignedTo=${staff.id}&active=true`}
                >
                  View all assigned active work
                </Link>
                {staff._count?.managedWorkOrders ||
                staff._count?.managedPlans ? (
                  <p className="mt-3 text-sm text-amber-900">
                    Also responsible for {staff._count.managedWorkOrders ?? 0}{" "}
                    unclosed managed jobs and {staff._count.managedPlans ?? 0}{" "}
                    active maintenance plans. Review manager assignments when
                    changing access.
                  </p>
                ) : null}
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Tools in custody</h2>
                  <p>
                    Latest 10 outstanding handovers. Deactivation does not
                    return physical tools.
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-slate-100">
                {staff.toolHoldings.map((issue) => (
                  <li className="p-5" key={issue.id}>
                    <Link
                      className="font-medium text-teal-800"
                      to={`/tools/${issue.tool.id}`}
                    >
                      {issue.tool.assetTag} · {issue.tool.name}
                    </Link>
                    <p className="mt-2 text-sm text-slate-500">
                      Issued {timestampLabel(issue.issuedAt, staff.timeZone)} ·
                      Return due:{" "}
                      {issue.expectedReturnAt
                        ? dateLabel(issue.expectedReturnAt)
                        : "Not set"}
                    </p>
                  </li>
                ))}
              </ul>
              {!staff.toolHoldings.length && (
                <p className="p-6 text-sm text-slate-500">
                  No tools currently held.
                </p>
              )}
              <div className="border-t border-slate-100 p-6">
                <Link
                  className="text-sm font-medium text-teal-800"
                  to={`/tools?issuedTo=${staff.id}`}
                >
                  View all tools held
                </Link>
              </div>
            </section>
          </div>
          {edit && (
            <StaffForm
              staff={staff}
              onClose={() => setEdit(false)}
              onSaved={() => {
                setEdit(false);
                source.reload();
                void refresh();
              }}
            />
          )}
          {end && (
            <Dialog
              title="End all sessions?"
              busy={action.busy}
              onClose={() => setEnd(false)}
            >
              <p className="text-sm text-slate-600">
                Sign {staff.fullName || staff.username} out of every current
                session. This includes your current session if you selected your
                own account. Their active cards remain usable.
              </p>
              <Status {...action} />
              <div className="mt-6 flex justify-end gap-3">
                <button
                  className="secondary-button"
                  disabled={action.busy}
                  onClick={() => setEnd(false)}
                >
                  Cancel
                </button>
                <button
                  className="danger-button"
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await engineeringApi(
                        `/staff/${staff.id}/end-sessions`,
                        "POST",
                        { expectedUpdatedAt: staff.updatedAt },
                      );
                      setEnd(false);
                      source.reload();
                      await refresh();
                    }, "Existing sessions ended.")
                  }
                >
                  End all sessions now
                </button>
              </div>
            </Dialog>
          )}
        </>
      )}
    </>
  );
}
