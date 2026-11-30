import { requestErrorMessage, connectionErrorMessage } from "./requestError";
import type { Role } from "../authorization";
export type Session = {
  user: { id: string; username: string; role: Role } | null;
  expiresAt?: string;
  developmentLoginEnabled?: boolean;
};
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/auth" + path, {
    method: body === undefined ? "GET" : "POST", credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw new Error(connectionErrorMessage); });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(requestErrorMessage(response.status, data?.error, {
      administrator_required: "Administrator access is required.",
      authentication_required: "Your session has ended. Please sign in again.",
      origin_rejected: "This site is not an authorized authentication origin.",
      rate_limited: "Too many attempts. Please wait before trying again.",
      code_invalid_or_expired: "This code is incorrect, expired or already used. After five incorrect attempts, request a new code.",
      sms_unavailable: "Unable to send your login code. Contact your administrator or try again later.",
    }));
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export function friendlyError(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
