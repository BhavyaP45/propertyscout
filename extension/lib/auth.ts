const TOKEN_KEY = "authToken";

export async function getAuthToken(): Promise<string | null> {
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
