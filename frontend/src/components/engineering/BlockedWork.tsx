import { useState, type FormEvent } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import { useCeremony } from "../../hooks/useCeremony";
import { canCoordinate } from "../../authorization";
import {
  engineeringApi,
  dateLabel,
  type WorkOrder,
  type Person,
  type ReminderSettings,
} from "../../engineering/api";
import { blockedReasons } from "../../engineering/jobWorkflow";
import { Dialog, LoadState } from "./UI";
import { Status } from "../Status";

export function BlockedWork({
  order,
  onEdit,
  editable,
}: {
  order: WorkOrder;
  onEdit: () => void;
  editable: boolean;
}) {
  const reminder=useData<ReminderSettings>("/scheduler-settings");
  const overdue =
    !!order.blockedFollowUpAt &&
    !!order.today &&
    order.blockedFollowUpAt.slice(0, 10) < order.today;
  return (
    <section
      aria-label="Work blocker"
      className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="font-semibold">
          {order.blockedReason
            ? blockedReasons[order.blockedReason]
            : "Work blocked"}
        </h2>
        {editable && (
          <button className="secondary-button text-sm" onClick={onEdit}>
            Update blocker
          </button>
        )}
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm">{order.waitingReason}</p>
      <p className="mt-2 text-xs">Reminders go to the follow-up owner, technician and responsible management{reminder.data ? ` at ${reminder.data.blockedReminderTime}, every ${reminder.data.blockedReminderEveryDays} day(s) (${reminder.data.timeZone})` : " on the department schedule"}, from the follow-up date until work resumes or the date is moved forward.</p>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-amber-800">Follow-up owner</dt>
          <dd className="mt-1 font-semibold">
            {order.blockedOwner?.fullName ||
              order.blockedOwner?.username ||
              "Not recorded — update this blocker"}
          </dd>
        </div>
        <div>
          <dt className="text-amber-800">Next follow-up</dt>
          <dd className="mt-1 font-semibold">
            {order.blockedFollowUpAt
              ? dateLabel(order.blockedFollowUpAt)
              : "Not recorded — update this blocker"}
            {overdue && " · Overdue"}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-amber-800">
        The follow-up owner tracks the blocker. The job’s assigned technician
        stays responsible for the work.
      </p>
    </section>
  );
}
export function BlockedWorkForm({
  order,
  onClose,
  onSaved,
}: {
  order: WorkOrder;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { session } = useAuth(),
    action = useCeremony(),
    team = useData<{ users: Person[] }>("/team");
  const [reason, setReason] = useState(order.blockedReason ?? ""),
    [note, setNote] = useState(order.waitingReason),
    [owner, setOwner] = useState(
      order.blockedOwnerId ?? session?.user?.id ?? "",
    ),
    [date, setDate] = useState(
      order.blockedFollowUpAt?.slice(0, 10) ?? order.today ?? "",
    );
  const options =
    team.data?.users.filter(
      (person) =>
        canCoordinate(session?.user?.role) ||
        person.id === session?.user?.id ||
        person.id === order.managerId,
    ) ?? [];
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await engineeringApi(`/work-orders/${order.id}`, "PATCH", {
        ...(order.status === "WAITING" ? {} : { status: "WAITING" }),
        waitingReason: note,
        blockedReason: reason,
        blockedOwnerId: owner,
        blockedFollowUpAt: date,
        expectedUpdatedAt: order.updatedAt,
      });
      onSaved();
    }, "Blocker saved. The follow-up owner, assigned staff and manager have been notified.");
  }
  return (
    <Dialog
      title={
        order.status === "WAITING"
          ? "Update work blocker"
          : "What is blocking this job?"
      }
      busy={action.busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={action.busy} className="space-y-4">
          <label className="block text-sm font-medium">
            Reason
            <select
              className="input mt-1"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              <option value="">Choose a reason</option>
              {Object.entries(blockedReasons).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            What needs to happen before work can continue?
            <textarea
              className="input mt-1 min-h-24"
              required
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <LoadState {...team} retry={team.reload} />
          <label className="block text-sm font-medium">
            Follow-up owner
            <select
              className="input mt-1"
              required
              disabled={team.loading || !!team.error}
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            >
              <option value="">Choose an active person</option>
              {options.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.fullName || person.username}
                  {person.id === session?.user?.id ? " (me)" : ""}
                </option>
              ))}
            </select>
          </label>
          {!canCoordinate(session?.user?.role) && (
            <p className="text-xs text-slate-500">
              Choose yourself or this job’s manager. Ask a supervisor if another
              person should follow up.
            </p>
          )}
          <label className="block text-sm font-medium">
            Next follow-up date
            <input
              type="date"
              className="input mt-1"
              required
              min={order.today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <p className="text-xs text-slate-500">
            Use the department calendar. This schedules the next check-in; it
            does not change the job’s due date.
          </p>
        </fieldset>
        <Status {...action} />
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            className="secondary-button"
            disabled={action.busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="primary-button"
            disabled={action.busy || team.loading || !!team.error}
          >
            Save blocker
          </button>
        </div>
      </form>
    </Dialog>
  );
}
