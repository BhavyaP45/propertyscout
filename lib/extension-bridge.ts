const EXTENSION_ID = process.env.NEXT_PUBLIC_EXTENSION_ID;

type ExtensionRequest =
  | { type: "AUTH_TOKEN"; token: string }
  | { type: "CLEAR_SCORE_CACHE" };

type ChromeRuntime = {
  sendMessage: (
    extensionId: string,
    message: ExtensionRequest,
    callback?: (response?: { success?: boolean }) => void,
  ) => void;
  lastError?: { message?: string };
};

function sendMessageToExtension(message: ExtensionRequest): Promise<boolean> {
  const g = globalThis as typeof globalThis & { chrome?: { runtime?: ChromeRuntime } };
  const runtime = g.chrome?.runtime;

  if (!EXTENSION_ID || !runtime?.sendMessage) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    try {
      runtime.sendMessage(EXTENSION_ID, message, (response) => {
        if (runtime.lastError) {
          resolve(false);
          return;
        }
        resolve(response?.success === true);
      });
    } catch {
      // Extension not installed — safe to ignore.
      resolve(false);
    }
  });
}

export function sendTokenToExtension(accessToken: string): void {
  void sendMessageToExtension({ type: "AUTH_TOKEN", token: accessToken });
}

export function clearExtensionScoreCache(): Promise<boolean> {
  return sendMessageToExtension({ type: "CLEAR_SCORE_CACHE" });
}
