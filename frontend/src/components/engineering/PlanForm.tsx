import { isManager } from "../../authorization";
import { useDraft } from "../../hooks/useDraft";
import { useData } from "../../engineering/useData";
import type { Person } from "../../engineering/api";
import type { Asset } from "../../engineering/assets";
import { AssetPicker } from "./AssetPicker";
import { useState, type FormEvent } from "react";
import { useCeremony } from "../../hooks/useCeremony";
import { engineeringApi, type Plan } from "../../engineering/api";
import { Dialog } from "./UI";
import { ChecklistEditor, newCheck } from "./ChecklistEditor";
import { Status } from "../Status";
export function PlanForm({
  plan,
  assetContext,
  onClose,
  onSaved,
}: {
  plan?: Plan;
  assetContext?: Asset;
  onClose: () => void;
  onSaved: () => void;
}) {
  const state = useCeremony();
  const team = useData<{ users: Person[] }>("/team");
  const [managerId, setManagerId] = useState(plan?.managerId ?? "");
  const [defaultTechnicianId,setDefaultTechnicianId] = useState(plan?.defaultTechnicianId ?? "");
  const [title, setTitle] = useState(plan?.title ?? "");
  const [asset, setAsset] = useState(
    plan?.asset ??
      (assetContext
        ? `${assetContext.assetTag} · ${assetContext.name}`.slice(0, 160)
        : ""),
  );
  const [assetId, setAssetId] = useState(
    plan?.assetId ?? assetContext?.id ?? "",
  );
  const [description, setDescription] = useState(plan?.description ?? "");
  const [interval, setInterval] = useState(plan?.intervalDays ?? 30);
  const [due, setDue] = useState(plan?.nextDueAt.slice(0, 10) ?? "");
  const [items, setItems] = useState(
    () =>
      plan?.items?.map((item) =>
        newCheck(item.label, item.required, item.readingUnit, item.section),
      ) ?? [newCheck()],
  );
  const draft = useDraft(
    `plan:${plan?.id ?? assetContext?.id ?? "new"}`,
    plan?.updatedAt ?? "new",
    { title, asset, assetId, managerId, defaultTechnicianId, description, interval, due, items },
    (value) => {
      setTitle(value.title);
      setAsset(value.asset);
      setAssetId(value.assetId);
      setManagerId(value.managerId);
      setDefaultTechnicianId(value.defaultTechnicianId ?? "");
      setDescription(value.description);
      setInterval(value.interval);
      setDue(value.due);
      setItems(value.items);
    },
  );
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!items.length) return;
    void state.run(async () => {
      await engineeringApi(
        plan ? `/maintenance-plans/${plan.id}` : "/maintenance-plans",
        plan ? "PATCH" : "POST",
        {
          title,
          asset,
          assetId: assetId || null,
          managerId: managerId || null,
          defaultTechnicianId:defaultTechnicianId || null,
          description,
          ...(plan ? { expectedUpdatedAt: plan.updatedAt } : {}),
          intervalDays: interval,
          nextDueAt: due,
          items: items.map(({ label, required, readingUnit, section }) => ({
            label,
            required,
            readingUnit,
            section,
          })),
        },
      );
      draft.clear();
      onSaved();
    }, "Maintenance plan saved.");
  }
  return (
    <Dialog
      title={plan ? "Edit maintenance plan" : "Create maintenance plan"}
      onClose={onClose}
      busy={state.busy}
    >
      <form onSubmit={submit}>
        {draft.status && (
          <p
            role="status"
            className="mb-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-900"
          >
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
        <fieldset disabled={state.busy} className="space-y-5">
          <div>
            <label className="label" htmlFor="planTitle">
              Plan name
            </label>
            <input
              id="planTitle"
              autoFocus
              className="input"
              maxLength={160}
              required
              placeholder="e.g. Generator weekly inspection"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <AssetPicker
            id="planRegisteredAsset"
            value={assetId}
            label={asset}
            onChange={(id, label) => {
              setAssetId(id);
              setAsset(label);
            }}
          />
          <div>
            <label className="label" htmlFor="planAsset">
              Equipment / asset
            </label>
            <input
              id="planAsset"
              readOnly={!!assetId}
              className="input"
              maxLength={160}
              required
              placeholder="e.g. Generator 01"
              value={asset}
              onChange={(event) => setAsset(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="planDescription">
              Instructions
            </label>
            <textarea
              id="planDescription"
              className="input min-h-20"
              maxLength={5000}
              placeholder="Scope, preparation and relevant instructions"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="planInterval">
                Repeat interval (days)
              </label>
              <input
                id="planInterval"
                type="number"
                min={1}
                max={3650}
                required
                className="input"
                value={interval}
                onChange={(event) => setInterval(Number(event.target.value))}
              />
            </div>
            <div>
              <label className="label" htmlFor="planDue">
                Next due date
              </label>
              <input
                id="planDue"
                type="date"
                required
                className="input"
                value={due}
                onChange={(event) => setDue(event.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="planTechnician">Default technician for recurring work</label>
            <select id="planTechnician" className="input" value={defaultTechnicianId} onChange={e=>setDefaultTechnicianId(e.target.value)}>
              <option value="">Unassigned — coordinator will assign</option>
              {plan?.defaultTechnicianId && !team.data?.users.some(u=>u.id===plan.defaultTechnicianId && u.role==="TECHNICIAN") &&
                <option value={plan.defaultTechnicianId}>Current technician (unavailable — choose another)</option>}
              {team.data?.users.filter(u=>u.role==="TECHNICIAN").map(user=><option key={user.id} value={user.id}>{user.fullName || user.username}</option>)}
            </select>
            <p className="mt-2 text-xs text-slate-500">New automatic jobs are assigned to this active technician. If unavailable, they go to the unassigned queue. Existing work orders keep their assignments.</p>
          </div>
          <div>
            <label className="label" htmlFor="planManager">
              Task manager for maintenance runs
            </label>
            <select
              id="planManager"
              className="input"
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
            >
              <option value="">All active managers / administrators</option>
              {plan?.managerId &&
                !team.data?.users.some(
                  (u) => u.id === plan.managerId && isManager(u.role),
                ) && (
                  <option value={plan.managerId}>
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
            {team.error && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {team.error}
              </p>
            )}
          </div>
        </fieldset>
        <ChecklistEditor
          items={items}
          onChange={setItems}
          disabled={state.busy}
        />
        {!items.length && (
          <p className="mt-3 text-sm text-amber-800">
            Add at least one checklist item.
          </p>
        )}
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          Completing a maintenance work order schedules the next run from its
          completion date. Template changes apply to new work orders.
        </p>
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
          <button
            className="primary-button"
            disabled={state.busy || !items.length}
          >
            {state.busy ? "Saving…" : plan ? "Save changes" : "Create plan"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
