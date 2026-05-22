const TOKEN_KEY = "authToken";

/** Buffer in seconds — treat token as expired this many seconds before actual expiry. */
const EXPIRY_BUFFER_S = 30;

/**
 * Decode the `exp` claim from a JWT without verifying the signature.
 * Returns the expiry as a Unix timestamp (seconds), or null if unparseable.
 */
function getJwtExpiry(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    // Base64url → Base64 → decode
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(base64);
    const payload = JSON.parse(json) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

/**
 * Check whether a JWT is expired (or will expire within EXPIRY_BUFFER_S).
 */
function isTokenExpired(token: string): boolean {
  const exp = getJwtExpiry(token);
  if (exp === null) return false; // Can't determine — assume valid
  return Date.now() / 1000 >= exp - EXPIRY_BUFFER_S;
}

/**
 * Get the stored auth token. Returns null if no token is stored or if the
 * token has expired. Expired tokens are automatically cleared from storage.
 */
export async function getAuthToken(): Promise<string | null> {
  const data = await chrome.storage.sync.get(TOKEN_KEY);
  const value = data[TOKEN_KEY];
  if (typeof value !== "string") return null;

  if (isTokenExpired(value)) {
    await chrome.storage.sync.remove(TOKEN_KEY);
    return null;
  }

  return value;
}

/**
 * Get the stored auth token WITHOUT checking expiry.
 * Used when you need the raw token regardless of validity (e.g. for diagnostics).
 */
export async function getAuthTokenRaw(): Promise<string | null> {
  const data = await chrome.storage.sync.get(TOKEN_KEY);
  const value = data[TOKEN_KEY];
  return typeof value === "string" ? value : null;
}

export async function setAuthToken(token: string): Promise<void> {
  await chrome.storage.sync.set({ [TOKEN_KEY]: token });
}

export async function clearAuthToken(): Promise<void> {
  await chrome.storage.sync.remove(TOKEN_KEY);
}

/**
 * Get the number of seconds until the stored token expires.
 * Returns null if no token is stored or expiry can't be determined.
 * Returns 0 if already expired.
 */
export async function getTokenTTL(): Promise<number | null> {
  const data = await chrome.storage.sync.get(TOKEN_KEY);
  const value = data[TOKEN_KEY];
  if (typeof value !== "string") return null;

  const exp = getJwtExpiry(value);
  if (exp === null) return null;

  const remaining = exp - Date.now() / 1000;
  return Math.max(0, Math.round(remaining));
}
