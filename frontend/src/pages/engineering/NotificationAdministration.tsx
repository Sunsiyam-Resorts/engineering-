import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { ContactDirectory } from "../../components/engineering/WhatsAppSettings";
import TelegramAdministration from "./TelegramAdministration";

export default function NotificationAdministration() {
  const { session } = useAuth();
  const [params] = useSearchParams();
  const channel =
    params.get("channel") === "whatsapp" ? "whatsapp" : "telegram";
  if (session?.user?.role !== "ADMIN")
    return <p role="alert">Administrator access is required.</p>;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Notifications</h1>
          <p>Manage department messaging channels, recipients and consent.</p>
        </div>
        <Link className="secondary-button" to="/notifications">
          Open my inbox
        </Link>
      </div>
      <nav
        aria-label="Notification channels"
        className="mb-6 flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1"
      >
        {(["telegram", "whatsapp"] as const).map((value) => (
          <Link
            key={value}
            to={`?channel=${value}`}
            aria-current={channel === value ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg px-5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${channel === value ? "bg-teal-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {value === "telegram" ? "Telegram" : "WhatsApp"}
          </Link>
        ))}
      </nav>
      {channel === "telegram" ? (
        <TelegramAdministration />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h2 className="text-xl font-semibold">WhatsApp recipients</h2>
              <p>Manage staff numbers and consent for WhatsApp task updates.</p>
            </div>
          </div>
          <ContactDirectory />
        </>
      )}
    </>
  );
}
