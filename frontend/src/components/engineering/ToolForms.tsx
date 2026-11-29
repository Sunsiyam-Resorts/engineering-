import { useState, type FormEvent } from "react";
import {
  engineeringApi,
  timestampLabel,
  type Person,
} from "../../engineering/api";
import type { Tool, ServiceStatus } from "../../engineering/tools";
import { useData } from "../../engineering/useData";
import { useCeremony } from "../../hooks/useCeremony";
import { Dialog, LoadState } from "./UI";
import { Status } from "../Status";
function FormActions({
  busy,
  onClose,
  label,
}: {
  busy: boolean;
  onClose: () => void;
  label: string;
}) {
  return (
    <div className="mt-7 flex justify-end gap-3 border-t border-slate-100 pt-5">
      <button
        type="button"
        className="secondary-button"
        disabled={busy}
        onClick={onClose}
      >
        Cancel
      </button>
      <button className="primary-button" disabled={busy}>
        {busy ? "Saving…" : label}
      </button>
    </div>
  );
}
export function ToolForm({
  tool,
  onClose,
  onSaved,
}: {
  tool?: Tool;
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useCeremony();
  const [tag, setTag] = useState(tool?.assetTag ?? "");
  const [name, setName] = useState(tool?.name ?? "");
  const [category, setCategory] = useState(tool?.category ?? "");
  const [serial, setSerial] = useState(tool?.serialNumber ?? "");
  const [description, setDescription] = useState(tool?.description ?? "");
  const [service, setService] = useState<ServiceStatus>(
    tool?.serviceStatus ?? "ACTIVE",
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await engineeringApi(
        tool ? `/tools/${tool.id}` : "/tools",
        tool ? "PATCH" : "POST",
        {
          name,
          category,
          serialNumber: serial,
          description,
          serviceStatus: service,
          ...(tool ? { expectedUpdatedAt: tool.updatedAt } : { assetTag: tag }),
        },
      );
      onSaved();
    }, "Tool saved.");
  }
  return (
    <Dialog
      title={tool ? "Edit tool" : "Register a tool"}
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit}>
        <fieldset disabled={action.busy} className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="toolTag">
                Tool tag
              </label>
              <input
                id="toolTag"
                className="input font-mono"
                required
                readOnly={!!tool}
                maxLength={40}
                value={tag}
                placeholder="e.g. ENG-T001"
                onChange={(event) => setTag(event.target.value.toUpperCase())}
              />
              <p className="mt-2 text-xs text-slate-500">
                Use letters, numbers, . _ / or - for a permanent tool tag.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="toolName">
                Tool name
              </label>
              <input
                id="toolName"
                className="input"
                required
                maxLength={160}
                value={name}
                placeholder="e.g. Cordless drill"
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="toolCategory">
                Category (optional)
              </label>
              <input
                id="toolCategory"
                className="input"
                maxLength={80}
                value={category}
                placeholder="e.g. Power tools"
                onChange={(event) => setCategory(event.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="toolSerial">
                Serial number (optional)
              </label>
              <input
                id="toolSerial"
                className="input"
                maxLength={120}
                value={serial}
                onChange={(event) => setSerial(event.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="toolDescription">
              Notes (optional)
            </label>
            <textarea
              id="toolDescription"
              className="input min-h-24"
              maxLength={2000}
              value={description}
              placeholder="Accessories, specifications or handling notes"
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="toolService">
              Service status
            </label>
            <select
              id="toolService"
              className="input"
              value={service}
              disabled={!!tool?.currentIssue}
              onChange={(event) =>
                setService(event.target.value as ServiceStatus)
              }
            >
              <option value="ACTIVE">In service</option>
              <option value="MAINTENANCE">Under maintenance</option>
              <option value="RETIRED">Retired</option>
            </select>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              {tool?.currentIssue
                ? "Record the current return before moving this tool out of service."
                : "Only tools in service can be issued. Retiring a tool preserves its history."}
            </p>
          </div>
        </fieldset>
        <Status {...action} />
        <FormActions
          busy={action.busy}
          onClose={onClose}
          label={tool ? "Save changes" : "Register tool"}
        />
      </form>
    </Dialog>
  );
}
export function IssueToolForm({
  tool,
  workOrder,
  today,
  onClose,
  onSaved,
}: {
  tool: Tool;
  workOrder?: import("../../engineering/api").WorkOrder;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const team = useData<{ users: Person[] }>("/team");
  const action = useCeremony();
  const [staff, setStaff] = useState(workOrder?.assignedToId ?? "");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await engineeringApi(`/tools/${tool.id}/issues`, "POST", {
        staffId: staff,
        workOrderId: workOrder?.id ?? null,
        expectedReturnAt: due || null,
        issueNote: note,
      });
      onSaved();
    }, "Tool issued.");
  }
  return (
    <Dialog title="Issue tool to staff" onClose={onClose} busy={action.busy}>
      <div className="mb-6 rounded-xl bg-teal-50 p-4">
        <p className="text-xs font-semibold text-teal-700">{tool.assetTag}</p>
        <h3 className="mt-1 font-semibold text-slate-800">{tool.name}</h3>
      </div>
      {workOrder && (
        <p className="mb-4 text-sm text-teal-800">
          For job WO-{String(workOrder.number).padStart(4, "0")} ·{" "}
          {workOrder.title}. Custody stays with the assigned staff member until
          a physical return is recorded.
        </p>
      )}
      <LoadState {...team} retry={team.reload} />
      {team.data && !team.error && (
        <form onSubmit={submit}>
          <fieldset disabled={action.busy} className="space-y-5">
            <div>
              <label className="label" htmlFor="toolStaff">
                Issue to staff member
              </label>
              <select
                id="toolStaff"
                disabled={!!workOrder}
                className="input"
                required
                value={staff}
                onChange={(event) => setStaff(event.target.value)}
              >
                <option value="">Choose a staff member</option>
                {team.data.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName
                      ? `${user.fullName} (${user.username})`
                      : user.username}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="toolDue">
                Expected return date (optional)
              </label>
              <input
                id="toolDue"
                type="date"
                min={today}
                className="input"
                value={due}
                onChange={(event) => setDue(event.target.value)}
              />
              <p className="mt-2 text-xs text-slate-500">
                Leave blank if no return date has been agreed.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="toolIssueNote">
                Issue notes (optional)
              </label>
              <textarea
                id="toolIssueNote"
                className="input min-h-24"
                maxLength={2000}
                placeholder="Purpose, accessories or handover details"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </fieldset>
          <p className="mt-5 text-sm leading-relaxed text-slate-500">
            Issuing records the staff member and the current time. The tool
            becomes unavailable for other assignments until its return is
            recorded.
          </p>
          <Status {...action} />
          <FormActions
            busy={action.busy}
            onClose={onClose}
            label="Issue tool"
          />
        </form>
      )}
    </Dialog>
  );
}
export function ReturnToolForm({
  tool,
  timeZone,
  onClose,
  onSaved,
}: {
  tool: Pick<Tool, "id" | "name" | "assetTag" | "currentIssue">;
  timeZone?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useCeremony();
  const [condition, setCondition] = useState<"GOOD" | "DAMAGED">("GOOD");
  const [note, setNote] = useState("");
  const issue = tool.currentIssue!;
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await engineeringApi(
        `/tools/${tool.id}/issues/${issue.id}/return`,
        "POST",
        { condition, returnNote: note },
      );
      onSaved();
    }, "Tool return recorded.");
  }
  return (
    <Dialog title="Record tool return" onClose={onClose} busy={action.busy}>
      <div className="mb-6 rounded-xl bg-slate-50 p-4">
        <p className="text-xs font-semibold text-teal-700">{tool.assetTag}</p>
        <h3 className="mt-1 font-semibold">{tool.name}</h3>
        <p className="mt-2 text-sm text-slate-500">
          Issued to{" "}
          <strong className="font-medium text-slate-700">
            {issue.staff.username}
          </strong>{" "}
          on {timestampLabel(issue.issuedAt, timeZone, true)}.
        </p>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={action.busy} className="space-y-5">
          <div>
            <label className="label" htmlFor="toolReturnCondition">
              Return condition
            </label>
            <select
              id="toolReturnCondition"
              className="input"
              value={condition}
              onChange={(event) =>
                setCondition(event.target.value as "GOOD" | "DAMAGED")
              }
            >
              <option value="GOOD">Good / ready to use</option>
              <option value="DAMAGED">Damaged / needs maintenance</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="toolReturnNote">
              Return notes{" "}
              {condition === "DAMAGED" ? "(required)" : "(optional)"}
            </label>
            <textarea
              id="toolReturnNote"
              className="input min-h-24"
              maxLength={2000}
              required={condition === "DAMAGED"}
              placeholder={
                condition === "DAMAGED"
                  ? "Describe the damage or fault"
                  : "Record accessories returned or other observations"
              }
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </fieldset>
        <p
          className={`mt-5 rounded-lg p-3 text-sm leading-relaxed ${condition === "DAMAGED" ? "bg-amber-50 text-amber-900" : "bg-teal-50 text-teal-900"}`}
        >
          {condition === "DAMAGED"
            ? "The tool will be marked for maintenance and cannot be issued again until an administrator restores it to service."
            : "Confirm that you have received the physical tool. Recording the return makes an in-service tool available for another assignment."}
        </p>
        <Status {...action} />
        <FormActions
          busy={action.busy}
          onClose={onClose}
          label="Confirm return"
        />
      </form>
    </Dialog>
  );
}
