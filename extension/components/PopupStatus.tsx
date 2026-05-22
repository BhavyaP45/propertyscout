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
      <div className="flex min-h-[100px] items-center justify-center font-body text-sm text-mist">
        Checking sign-in status...
      </div>
    );
  }

  if (authState === "authenticated") {
    return (
      <div className="space-y-3">
        <div className="rounded-card bg-lime-light p-3">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-lime">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12l5 5l10-10" />
              </svg>
            </div>
            <span className="font-body text-sm font-semibold text-lime-deep">You're all set</span>
          </div>
          <p className="mt-1.5 font-body text-xs text-lime-deep/70">
            Visit any listing on realtor.ca to score it.
          </p>
        </div>
        <button
          type="button"
          className="w-full rounded-btn bg-grape px-4 py-2.5 font-body text-sm font-semibold text-white shadow-sm transition-all hover:bg-grape-deep active:scale-[0.96]"
          onClick={() => openTab(DASHBOARD_URL)}
        >
          Manage Profile
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-card bg-mango-light p-3">
        <p className="font-display text-sm font-bold text-mango-deep">
          Score any listing instantly
        </p>
        <p className="mt-1 font-body text-xs text-mango-deep/70">
          Sign in to match listings against your lifestyle.
        </p>
      </div>
      <button
        type="button"
        className="w-full rounded-btn bg-mango px-6 py-2.5 font-body text-sm font-semibold text-white shadow-sm transition-all hover:bg-mango-deep active:scale-[0.96]"
        onClick={() => openTab(WEB_APP_URL)}
      >
        Get Started
      </button>
    </div>
  );
}
