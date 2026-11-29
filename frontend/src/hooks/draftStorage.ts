const prefix = "engineering:draft:";
export function clearSessionDrafts() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
  } catch {
    /* Private browser storage may be unavailable. */
  }
}

export function hasCurrentDraft(
  userId: string,
  expiresAt: string | undefined,
  record: string,
  version: string,
) {
  try {
    const raw = sessionStorage.getItem(
      `engineering:draft:${userId}:${expiresAt}:${record}`,
    );
    if (!raw) return false;
    const draft = JSON.parse(raw);
    return (
      draft.version === version &&
      !!draft.value &&
      Date.now() - draft.savedAt < 86400000
    );
  } catch {
    return false;
  }
}
