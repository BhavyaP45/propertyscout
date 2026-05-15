import { useEffect, useState } from "react";

type AuthState = "loading" | "authenticated" | "unauthenticated";

const WEB_APP_BASE_URL = import.meta.env.WXT_PUBLIC_WEB_APP_URL ?? "http://localhost:3000";

const buildWebAppUrl = (path: string) => new URL(path, WEB_APP_BASE_URL).toString();

const WEB_APP_URL = buildWebAppUrl("/onboarding/map");
const DASHBOARD_URL = buildWebAppUrl("/dashboard");

export function PopupStatus() {
  const [authState, setAuthState] = useState<AuthState>("loading");

  useEffect(() => {
    chrome.runtime.sendMessage({ type: "GET_AUTH_STATUS" }, (response?: { authenticated?: boolean }) => {
      if (chrome.runtime.lastError) {
        setAuthState("unauthenticated");
        return;
      }
      setAuthState(response?.authenticated ? "authenticated" : "unauthenticated");
    });
  }, []);

  const openTab = (url: string) => {
    void chrome.tabs.create({ url });
  };

  if (authState === "loading") {
    return (
      <div className="flex min-h-[170px] items-center justify-center text-sm text-slate-600">
        Checking sign-in status...
      </div>
    );
  }

  if (authState === "authenticated") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-emerald-700">
          <span className="text-base">●</span>
          <span className="text-sm font-medium">✓ Signed in</span>
        </div>
        <button
          type="button"
          className="text-sm font-medium text-blue-700 hover:text-blue-800"
          onClick={() => openTab(DASHBOARD_URL)}
        >
          Manage Profile
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">Sign in to get started</p>
      <button
        type="button"
        className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        onClick={() => openTab(WEB_APP_URL)}
      >
        Open Property Scout
      </button>
    </div>
  );
}
