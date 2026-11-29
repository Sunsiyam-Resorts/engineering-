import { canCoordinate, isManager } from "../../authorization";
import { useDraft } from "../../hooks/useDraft";
import type { Asset } from "../../engineering/assets";
import { AssetPicker } from "./AssetPicker";
import { useState, type FormEvent } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  priorities,
  type Check,
  type Person,
  type Priority,
  type WorkOrder,
} from "../../engineering/api";
import { Dialog } from "./UI";
import { ChecklistEditor, type DraftCheck } from "./ChecklistEditor";
import { Status } from "../Status";
export function WorkOrderForm({
  order,
  followUp,
  assetContext,
  onClose,
  onSaved,
}: {
  order?: WorkOrder;
  followUp?: { order: WorkOrder; item: Check };
  assetContext?: Asset;
  onClose: () => void;
  onSaved: (order: WorkOrder) => void;
}) {
  const { session } = useAuth();
  const admin = canCoordinate(session?.user?.role);
  const team = useData<{ users: Person[] }>("/team");
  const state = useCeremony();
  const initial = order ?? followUp?.order;
  const [managerId, setManagerId] = useState(initial?.managerId ?? "");
  const [title, setTitle] = useState(
    order?.title ??
      (followUp ? `Follow-up: ${followUp.item.label}`.slice(0, 160) : ""),
  );
  const [asset, setAsset] = useState(
    initial?.asset ??
      (assetContext
        ? `${assetContext.assetTag} · ${assetContext.name}`.slice(0, 160)
        : ""),
  );
  const [assetId, setAssetId] = useState(
    initial?.assetId ?? assetContext?.id ?? "",
  );
  const [description, setDescription] = useState(
    order?.description ?? followUp?.item.note ?? "",
  );
  const [priority, setPriority] = useState<Priority>(
    order?.priority ?? (followUp ? "HIGH" : "NORMAL"),
  );
  const [due, setDue] = useState(order?.dueAt?.slice(0, 10) ?? "");
  const [assignee, setAssignee] = useState(
    initial?.assignedToId ?? (admin ? "" : (session?.user?.id ?? "")),
  );
  const [items, setItems] = useState<DraftCheck[]>([]);
  const draft = useDraft(
    `work:${order?.id ?? followUp?.item.id ?? assetContext?.id ?? "new"}`,
    order?.updatedAt ?? followUp?.order.updatedAt ?? "new",
    {
      title,
      asset,
      assetId,
      description,
      priority,
      due,
      assignee,
      managerId,
      items,
    },
    (value) => {
      setTitle(value.title);
      setAsset(value.asset);
      setAssetId(value.assetId);
      setDescription(value.description);
      setPriority(value.priority);
      setDue(value.due);
      setAssignee(value.assignee);
      setManagerId(value.managerId);
      setItems(value.items);
    },
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    void state.run(async () => {
      const result = await engineeringApi<WorkOrder>(
        followUp
          ? `/work-orders/${followUp.order.id}/items/${followUp.item.id}/follow-ups`
          : order
            ? `/work-orders/${order.id}`
            : "/work-orders",
        order ? "PATCH" : "POST",
        {
          title,
          ...(order ? { expectedUpdatedAt: order.updatedAt } : {}),
          ...(!followUp ? { asset, assetId: assetId || null } : {}),
          ...(admin ? { managerId: managerId || null } : {}),
          description,
          priority,
          dueAt: due || null,
          assignedToId: assignee || null,
          ...(!order && items.length
            ? {
                items: items.map(
                  ({ label, required, readingUnit, section }) => ({
                    label,
                    readingUnit,
                    section,
                    required,
                  }),
                ),
              }
            : {}),
        },
      );
      draft.clear();
      onSaved(result);
    }, "Work order saved.");
  }
  return (
    <Dialog
      title={
        followUp
          ? "Create defect follow-up"
          : order
            ? "Edit work order"
            : "Create work order"
      }
      onClose={onClose}
      busy={state.busy}
    >
      <form onSubmit={submit}>
        {draft.status && (
          <p className="mb-4 text-sm text-slate-500" role="status">
            {draft.status} Drafts clear when you sign out.{" "}
            <button
              type="button"
              className="ml-2 underline"
              onClick={draft.discard}
            >
              Discard draft
            </button>
          </p>
        )}
        <fieldset disabled={state.busy} className="space-y-5">
          <div>
            <label className="label" htmlFor="workTitle">
              Work order title
            </label>
            <input
              id="workTitle"
              autoFocus
              className="input"
              required
              maxLength={160}
              placeholder="e.g. Inspect generator cooling system"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          {!followUp && !order?.sourceItemId && (
            <AssetPicker
              id="workRegisteredAsset"
              value={assetId}
              label={asset}
              onChange={(id, label) => {
                setAssetId(id);
                setAsset(label);
              }}
            />
          )}
          <div>
            <label className="label" htmlFor="workAsset">
              Equipment / asset
            </label>
            <input
              id="workAsset"
              readOnly={!!assetId || !!followUp || !!order?.sourceItemId}
              className="input"
              required
              maxLength={160}
              placeholder="e.g. Generator 01"
              value={asset}
              onChange={(event) => setAsset(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="workDescription">
              Description
            </label>
            <textarea
              id="workDescription"
              className="input min-h-24"
              maxLength={5000}
              placeholder="Describe the issue, scope or work to carry out"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="workPriority">
                Priority
              </label>
              <select
                id="workPriority"
                className="input"
                value={priority}
                onChange={(event) =>
                  setPriority(event.target.value as Priority)
                }
              >
                {Object.entries(priorities).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="workDue">
                Due date
              </label>
              <input
                id="workDue"
                className="input"
                type="date"
                value={due}
                onChange={(event) => setDue(event.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="workAssignee">
              Assigned to
            </label>
            {admin ? (
              <select
                id="workAssignee"
                className="input"
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
              >
                <option value="">Unassigned</option>
                {team.data?.users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName
                      ? `${user.fullName} (${user.username})`
                      : user.username}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="workAssignee"
                className="input"
                readOnly
                value={session?.user?.username ?? ""}
              />
            )}
            <p className="mt-2 text-xs text-slate-500">
              {admin
                ? "Choose an active department staff member or assign later."
                : "New work orders are assigned to you. Administrators can reassign work."}
            </p>
            {team.error && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {team.error}
              </p>
            )}
          </div>
          {admin && (
            <div>
              <label className="label" htmlFor="workManager">
                Task manager
              </label>
              <select
                id="workManager"
                className="input"
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
              >
                <option value="">All active managers / administrators</option>
                {initial?.managerId &&
                  !team.data?.users.some(
                    (u) => u.id === initial.managerId && isManager(u.role),
                  ) && (
                    <option value={initial.managerId}>
                      Current manager (unavailable)
                    </option>
                  )}
                {team.data?.users
                  .filter((u) => isManager(u.role))
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.username}
                    </option>
                  ))}
              </select>
              <p className="mt-2 text-sm text-slate-500">
                The assignee and manager receive task notifications. Without a
                named manager, active managers and administrators are notified.
              </p>
            </div>
          )}
        </fieldset>
        {!order && !followUp && (
          <ChecklistEditor
            items={items}
            onChange={setItems}
            disabled={state.busy}
          />
        )}
        <Status {...state} />
        <div className="mt-8 flex justify-end gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            className="secondary-button"
            disabled={state.busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="primary-button" disabled={state.busy}>
            {state.busy
              ? "Saving…"
              : order
                ? "Save changes"
                : followUp
                  ? "Create follow-up"
                  : "Create work order"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
