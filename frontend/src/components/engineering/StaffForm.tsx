import type { Role } from "../../authorization";
import { useState, type FormEvent } from "react";
import { engineeringApi } from "../../engineering/api";
import type { Staff } from "../../engineering/staff";
import { useCeremony } from "../../hooks/useCeremony";
import { useAuth } from "../../hooks/useAuth";
import { Dialog } from "./UI";
import { Status } from "../Status";
export function StaffForm({
  staff,
  onClose,
  onSaved,
}: {
  staff?: Staff;
  onClose: () => void;
  onSaved: (staff: Staff) => void;
}) {
  const { session } = useAuth(),
    action = useCeremony();
  const self = staff?.id === session?.user?.id;
  const [username, setUsername] = useState(staff?.username ?? ""),
    [fullName, setFullName] = useState(
      staff?.fullName || staff?.username || "",
    ),
    [jobTitle, setJobTitle] = useState(staff?.jobTitle ?? ""),
    [department, setDepartment] = useState(staff?.department ?? "Engineering"),
    [email, setEmail] = useState(staff?.email ?? ""),
    [phoneNumber, setPhoneNumber] = useState(staff?.phoneNumber ?? ""),
    [role, setRole] = useState(staff?.role ?? "TECHNICIAN"),
    [active, setActive] = useState(staff?.active ?? true),
    [confirmed, setConfirmed] = useState(false);
  const sensitive =
    (!staff && role !== "TECHNICIAN") ||
    (!!staff && (role !== staff.role || active !== staff.active));
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      const result = await engineeringApi<Staff>(
        staff ? `/staff/${staff.id}` : "/staff",
        staff ? "PATCH" : "POST",
        {
          fullName,
          jobTitle,
          department,
          email,
          phoneNumber,
          role,
          ...(staff
            ? { active, expectedUpdatedAt: staff.updatedAt }
            : { username }),
        },
      );
      onSaved(result);
    }, "Staff account saved.");
  }
  return (
    <Dialog
      title={staff ? "Edit staff account" : "Add staff member"}
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit}>
        <fieldset disabled={action.busy} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Full name
              <input
                autoComplete="off"
                className="input mt-2"
                required
                maxLength={160}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Staff number
              <input
                className="input mt-2"
                readOnly
                value={staff?.staffNumber ?? "Assigned automatically"}
              />
            </label>
          </div>
          <label className="block text-sm font-medium">
            Username
            <input
              className="input mt-2"
              required
              maxLength={80}
              pattern="[a-zA-Z0-9._@\-]+"
              disabled={!!staff}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <span className="mt-1 block text-xs text-slate-500">
              Permanent account reference. Sign in using the registered phone number.
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Job title
              <input
                className="input mt-2"
                maxLength={100}
                placeholder="e.g. Electrician"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Department
              <input
                className="input mt-2"
                required
                maxLength={100}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </label>
          </div>
          <label className="block text-sm font-medium">
            Login mobile number
            <input className="input mt-2" type="tel" autoComplete="tel" required={!staff || self}
              placeholder="+960 7XXXXXX" maxLength={20} value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)} />
            <span className="mt-1 block text-xs text-slate-500">A unique Maldives mobile number. Changing it ends existing sessions.</span>
          </label>
          <label className="block text-sm font-medium">
            Email (optional)
            <input
              className="input mt-2"
              type="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Access role
            <select
              className="input mt-2"
              value={role}
              disabled={self}
              onChange={(e) => {
                setRole(e.target.value as Role);
                setConfirmed(false);
              }}
            >
              <option value="TECHNICIAN">
                Technician — perform assigned work
              </option>
              <option value="SUPERVISOR">
                Supervisor — assign work and verify submissions
              </option>
              <option value="MANAGER">
                Manager — assign work and approve closure
              </option>
              <option value="ADMIN">
                Administrator — global access, all department rights
              </option>
            </select>
          </label>
          <p className="text-sm text-slate-500">
            Administrators have all department rights. Each review stage requires a different person.
          </p>
          {staff && (
            <label className="block text-sm font-medium">
              Account status
              <select
                className="input mt-2"
                value={active ? "active" : "inactive"}
                disabled={self}
                onChange={(e) => {
                  setActive(e.target.value === "active");
                  setConfirmed(false);
                }}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive — sign-in blocked</option>
              </select>
            </label>
          )}
          {self && (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              Another administrator must change your access role or deactivate
              your account.
            </p>
          )}
          {sensitive && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <p>
                {!active
                  ? "This will block sign-in and end existing sessions. Jobs, held tools and history stay linked; reassign outstanding duties separately."
                  : role === "ADMIN" && staff?.role !== "ADMIN"
                    ? "This grants full administrator access, including staff and phone number management. Existing sessions will end when a role changes."
                    : "Changing access ends existing sessions. The staff member must sign in again with an SMS code."}
              </p>
              <label className="mt-3 flex items-start gap-2">
                <input
                  className="mt-1"
                  type="checkbox"
                  checked={confirmed}
                  required
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I have reviewed this access change.
              </label>
            </div>
          )}
          <Status {...action} />
          <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="primary-button"
              disabled={action.busy || (sensitive && !confirmed)}
            >
              {action.busy
                ? "Saving…"
                : staff
                  ? "Save staff account"
                  : "Create staff account"}
            </button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
