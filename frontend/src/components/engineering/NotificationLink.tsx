import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useData } from "../../engineering/useData";
import type { Inbox } from "../../engineering/notifications";
import { Icon } from "./Icon";
export function NotificationLink() {
  const source = useData<Inbox>("/notifications?unread=true&limit=1");
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") source.reload();
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("notifications-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("notifications-changed", refresh);
    };
  }, [source.reload]);
  const count = source.data?.unreadCount;
  return (
    <Link
      to="/notifications"
      className="icon-button relative"
      aria-label={`Notifications${count ? `, ${count} unread` : ""}`}
    >
      <Icon name="bell" />
      {!!count && (
        <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-teal-800 px-1 py-0.5 text-center text-[10px] font-semibold leading-3 text-white ring-2 ring-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
      {source.error && (
        <span className="sr-only">Unable to refresh unread count</span>
      )}
    </Link>
  );
}
