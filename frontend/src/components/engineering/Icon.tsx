const paths: Record<string, string> = {
  tools: "M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M4 7h16a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Z M3 12h18 M10 12v3h4v-3",
  dashboard: "M4 3h5a1 1 0 0 1 1 1v6H3V4a1 1 0 0 1 1-1Z M15 3h5a1 1 0 0 1 1 1v3h-7V4a1 1 0 0 1 1-1Z M3 14h7v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6Z M14 11h7v9a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-9Z",
  work: "M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2 M9 3h6v4H9z M8 12h8 M8 16h5",
  maintenance:
    "M14.5 6.5a5 5 0 0 0-6.6 6.6l-5 5a2.1 2.1 0 0 0 3 3l5-5a5 5 0 0 0 6.6-6.6l-3 3-3-3 3-3Z",
  plus: "M12 5v14 M5 12h14",
  search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  clock: "M12 8v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  check: "M5 12l4 4L19 6",
  close: "M6 6l12 12 M6 18L18 6",
  calendar: "M4 5h16v16H4z M8 2v6 M16 2v6 M4 10h16 M8 14h2 M14 14h2",
  alert: "M12 3L2 21h20z M12 9v5 M12 17v1",
  card: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M2 9h20 M6 14h3 M6 17h6 M17 13v4",
  logout: "M9 4H4v16h5 M10 12h12 M17 7l5 5-5 5",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  chevron: "M9 5l7 7-7 7",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 8 0 0 1 16 0v2",
  pause: "M8 5v14 M16 5v14",
  play: "M7 4l14 8-14 8z",
  edit: "M15 4l5 5 M3 21l6-2L21 7l-5-5L4 14z",
  trash: "M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7",
  notes: "M4 3h16v14H9l-5 4z M8 7h8 M8 11h6",
  asset: "m12 3 9 5-9 5-9-5 9-5Z M3 8v9l9 5 9-5V8 M12 13v9 M7.5 5.5l9 5",
  building: "M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16 M2 21h20 M8 7h1 M15 7h1 M8 11h1 M15 11h1 M9 21v-6h6v6",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8",
  shield: "M12 3 3 7v5c0 5 9 10 9 10s9-5 9-10V7l-9-4Z m-4 9 3 3 5-6",
  settings: "M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5.6 5.6l2.1 2.1 M16.3 16.3l2.1 2.1 M5.6 18.4l2.1-2.1 M16.3 7.7l2.1-2.1 M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  message: "M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 0 1-1-4V9a8 8 0 0 1 8-7h2a8 8 0 0 1 8 8v1Z M7 8h10 M7 12h6",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
  arrow: "M5 12h14 m-6-6 6 6-6 6",
  inbox: "M4 4h16l2 10v6H2v-6L4 4Z M2 14h6l2 3h4l2-3h6",
  key: "M15 4a5 5 0 1 1-3 9L4 21H2v-4l7-7a5 5 0 0 1 6-6Z M16 7h.01",
  refresh: "M21 3v6h-6 M3 21v-6h6 M20 9a8 8 0 0 0-14-4 M4 15a8 8 0 0 0 14 4",
};
export function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: string;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name] ?? paths.work} />
    </svg>
  );
}
