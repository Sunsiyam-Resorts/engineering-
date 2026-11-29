import { requestErrorMessage, connectionErrorMessage } from "./requestError";
import type { Role } from "../authorization";
import {
  startAuthentication,
  startRegistration,
  browserSupportsWebAuthn,
  type PublicKeyCredentialRequestOptionsJSON,
  type PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";
export type Session = {
  user: { id: string; username: string; role: Role } | null;
  bootstrap?: boolean;
  cardNumberTestMode?: boolean;
  cardNumberLoginEnabled?: boolean;
  expiresAt?: string;
};
export type Card = {
  id: string;
  kind: "WEBAUTHN" | "CARD_NUMBER_TEST";
  label: string;
  userId: string;
  user: { username: string };
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
};
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/auth" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw new Error(connectionErrorMessage); });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const messages: Record<string, string> = {
      credential_already_registered:
        "This card is already assigned. Use another card; revoked card numbers cannot be reassigned.",
      administrator_required: "Administrator access is required.",
      authentication_required: "Your session has ended. Please sign in again.",
      origin_rejected: "This site is not an authorized authentication origin.",
      challenge_invalid_or_expired:
        "This request expired or was already used. Please try again.",
      rate_limited: "Too many requests. Please wait a minute.",
      authentication_failed:
        "The card could not be verified. Please try again.",
      user_not_found: "No active authentication user has that ID.",
      setup_ticket_invalid: "This setup link has expired or was already used.",
      external_discoverable_card_required:
        "Use an external FIDO2 card that supports discoverable credentials.",
      bootstrap_self_only: "Complete your own administrator card setup first.",
    };
    throw new Error(
      requestErrorMessage(response.status, data?.error, messages),
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export async function login(progress: (text: string) => void) {
  if (!window.isSecureContext || !browserSupportsWebAuthn())
    throw new Error(
      "Use a WebAuthn-compatible browser over HTTPS (or localhost for development).",
    );
  progress("Preparing a secure request…");
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>(
    "/login/options",
    {},
  );
  progress("Tap your card when your browser asks…");
  const response = await startAuthentication({ optionsJSON });
  progress("Verifying your card…");
  await api("/login/verify", response);
}
export async function enroll(
  userId: string,
  label: string,
  progress: (text: string) => void,
) {
  if (!window.isSecureContext || !browserSupportsWebAuthn())
    throw new Error(
      "WebAuthn requires a compatible browser and secure context.",
    );
  progress("Preparing card enrollment…");
  const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>(
    "/register/options",
    { userId, label },
  );
  progress("Present the new card to your device or reader…");
  const response = await startRegistration({ optionsJSON });
  progress("Verifying the new card…");
  await api("/register/verify", response);
}
export function friendlyError(error: unknown) {
  if (
    error instanceof Error &&
    ["NotAllowedError", "AbortError"].includes(error.name)
  )
    return "Authentication was cancelled or timed out. Tap your card and try again.";
  if (error instanceof Error && error.name === "InvalidStateError")
    return "This card already has a credential for this account. Try another card.";
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
