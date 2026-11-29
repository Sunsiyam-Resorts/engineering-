import { useState, type FormEvent } from "react";
import { useCeremony } from "../../hooks/useCeremony";
import { engineeringApi, type WorkOrder } from "../../engineering/api";
import { Dialog } from "./UI";
import { Status } from "../Status";
export function NotifyWork({ order }: { order: WorkOrder }) {
  const [recipients, setRecipients] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const action = useCeremony();
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      const result = await engineeringApi<{ recipients: number }>(
        `/work-orders/${order.id}/notify`,
        "POST",
        { message },
      );
      setOpen(false);
      setMessage("");
      setRecipients(result.recipients);
    }, "Task notification created.");
  }
  return (
    <div className="border-t border-slate-100 p-6">
      <p className="mb-3 text-sm text-slate-500">
        Notifications go to{" "}
        {order.assignedTo?.username ?? "the assignee once assigned"} and{" "}
        {order.manager?.username ?? "all active administrators"}. WhatsApp
        delivery follows each recipient’s opt-in settings.
      </p>
      <button className="secondary-button" onClick={() => setOpen(true)}>
        Notify assignee and manager
      </button>
      {recipients !== null && (
        <p className="mt-3 text-sm text-teal-700">
          Created for {recipients} recipient{recipients === 1 ? "" : "s"}.
        </p>
      )}
      <Status {...action} />
      {open && (
        <Dialog
          title="Send task notification"
          busy={action.busy}
          onClose={() => setOpen(false)}
        >
          <form onSubmit={submit}>
            <label className="label" htmlFor="taskMessage">
              Message
            </label>
            <textarea
              id="taskMessage"
              className="input min-h-28"
              required
              maxLength={1000}
              value={message}
              disabled={action.busy}
              onChange={(e) => setMessage(e.target.value)}
            />
            <p className="mt-3 text-sm text-slate-500">
              Creates a private in-app alert and queues WhatsApp for recipients
              who opted in when delivery is configured.
            </p>
            <Status {...action} />
            <div className="mt-6 flex justify-end gap-3">
              <button
                className="secondary-button"
                type="button"
                disabled={action.busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button className="primary-button" disabled={action.busy}>
                Send notification
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
