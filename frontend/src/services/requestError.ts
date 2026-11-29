const serviceUnavailable =
  "The service is temporarily unavailable. Please try again shortly. If this continues, ask your administrator to check the server and database connection.";

export function requestErrorMessage(
  status: number,
  code: unknown,
  messages: Record<string, string>,
): string {
  // Only display known messages; server responses can contain internal details.
  if (typeof code === "string" && Object.hasOwn(messages, code))
    return messages[code];
  if (code === "audit_unavailable" || status >= 500) return serviceUnavailable;
  if (status === 429) return "Too many requests. Please wait a minute and try again.";
  if (status === 400) return "Check the entered details and try again.";
  if (status === 404) return "This service or record is unavailable. Refresh the page and try again.";
  return "The request could not be completed. Please try again.";
}

export const connectionErrorMessage =
  "Unable to reach the server. Check your connection and try again.";
