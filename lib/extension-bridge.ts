const EXTENSION_ID = process.env.NEXT_PUBLIC_EXTENSION_ID;

type ChromeRuntime = {
  sendMessage: (
    extensionId: string,
    message: { type: "AUTH_TOKEN"; token: string },
    callback?: () => void,
  ) => void;
  lastError?: { message?: string };
};

export function sendTokenToExtension(accessToken: string): void {
  const g = globalThis as typeof globalThis & { chrome?: { runtime?: ChromeRuntime } };
  const runtime = g.chrome?.runtime;

  if (!EXTENSION_ID || !runtime?.sendMessage) {
    return;
  }

  try {
    runtime.sendMessage(EXTENSION_ID, { type: "AUTH_TOKEN", token: accessToken }, () => {
      void runtime.lastError;
    });
  } catch {
    // Extension not installed — safe to ignore.
  }
}
