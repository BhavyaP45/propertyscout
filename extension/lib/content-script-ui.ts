import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { Sidebar } from "../components/Sidebar";
import type { ListingExtractor, ExtractionDiagnostics } from "./extract";
import type { ListingData } from "../types/listing";
import type { ContentScriptContext } from "wxt/utils/content-script-context";

const HOST_SELECTOR = `[data-property-scout-pane]`;
const REFRESH_DEBOUNCE_MS = 180;

export const SIDEBAR_CSS = `
  :host {
    position: fixed !important;
    right: 14px !important;
    top: 14px !important;
    z-index: 2147483647 !important;
    pointer-events: none !important;
    width: auto !important;
    height: auto !important;
    display: block !important;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }

  .sb-float-wrap { pointer-events: auto; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  .sb-score-btn { border: none; border-radius: 8px; background: #0e7490; color: #ecfeff; padding: 10px 18px; font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.3); transition: background 0.15s; }
  .sb-score-btn:hover:not(:disabled) { background: #0891b2; }
  .sb-score-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .sb-pulse { animation: sb-pulse-anim 1.5s ease-in-out infinite; }
  @keyframes sb-pulse-anim { 0%, 100% { opacity: 0.55; } 50% { opacity: 0.85; } }
  .sb-error-toast { margin-top: 6px; font-size: 11px; color: #fca5a5; background: rgba(15, 23, 42, 0.9); border: 1px solid #7f1d1d; border-radius: 6px; padding: 6px 10px; max-width: 220px; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
  .sb-address-hint { margin-top: 4px; font-size: 11px; color: #94a3b8; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
  .sb-address { font-size: 12px; color: #cbd5e1; margin-top: 6px; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

  .sb-tab { display: flex; align-items: baseline; gap: 3px; border: none; border-left: 3px solid; border-radius: 0 8px 8px 0; background: rgba(2, 6, 23, 0.94); color: #f8fafc; padding: 10px 14px 10px 12px; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.35); font-family: Inter, ui-sans-serif, system-ui, sans-serif; transition: transform 0.15s; pointer-events: auto; }
  .sb-tab:hover { transform: translateX(-2px); }
  .sb-tab-score { font-size: 20px; font-weight: 800; }
  .sb-tab-label { font-size: 11px; color: #94a3b8; font-weight: 600; }

  .sb-panel { width: 360px; max-height: calc(100vh - 28px); display: flex; flex-direction: column; border: 1px solid #334155; border-radius: 12px; background: rgba(2, 6, 23, 0.96); color: #f8fafc; box-shadow: 0 20px 40px rgba(0,0,0,.5); font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; overflow: hidden; pointer-events: auto; }

  .sb-panel-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid #1e293b; }
  .sb-panel-title { font-size: 13px; font-weight: 700; color: #a5f3fc; letter-spacing: 0.3px; }
  .sb-close { border: none; background: transparent; color: #94a3b8; font-size: 20px; cursor: pointer; padding: 0 2px; line-height: 1; }
  .sb-close:hover { color: #f8fafc; }

  .sb-score-section { padding: 16px 14px 12px; border-bottom: 1px solid #1e293b; text-align: center; }
  .sb-score-big { font-size: 42px; font-weight: 800; line-height: 1; }
  .sb-score-of { font-size: 13px; color: #64748b; font-weight: 600; margin-top: 2px; }
  .sb-bar-track { height: 5px; background: #1e293b; border-radius: 3px; margin: 12px 0 10px; }
  .sb-bar-fill { height: 100%; border-radius: 3px; transition: width 0.4s ease; }
  .sb-rescore { border: 1px solid #334155; border-radius: 6px; background: transparent; color: #94a3b8; padding: 4px 10px; font-size: 11px; cursor: pointer; transition: color 0.15s, border-color 0.15s; }
  .sb-rescore:hover:not(:disabled) { color: #e2e8f0; border-color: #475569; }
  .sb-rescore:disabled { opacity: 0.5; cursor: not-allowed; }

  .sb-body { overflow-y: auto; padding: 10px 14px 14px; flex: 1; }

  .sb-section { margin-bottom: 14px; }
  .sb-section:last-child { margin-bottom: 0; }
  .sb-section-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .sb-section-title { font-size: 12px; font-weight: 700; color: #bae6fd; }
  .sb-section-score { font-size: 11px; font-weight: 600; color: #64748b; }

  .sb-row { border: 1px solid #1e293b; border-radius: 8px; background: rgba(15, 23, 42, 0.5); padding: 8px 10px; margin-bottom: 6px; }
  .sb-row:last-child { margin-bottom: 0; }
  .sb-row-main { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; }
  .sb-row-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sb-row-details { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 4px; font-size: 11px; color: #cbd5e1; }
  .sb-sep { color: #334155; }
  .sb-muted { color: #64748b; }
  .sb-error-text { color: #fca5a5; }
  .sb-notice { margin-top: 8px; font-size: 11px; line-height: 1.4; }

  .sb-type-badge { font-size: 10px; color: #94a3b8; background: rgba(51, 65, 85, 0.6); border-radius: 4px; padding: 1px 5px; flex-shrink: 0; }
  .sb-importance-badge { font-size: 10px; border-radius: 4px; padding: 1px 5px; flex-shrink: 0; }
  .sb-importance-badge[data-importance="critical"] { color: #fca5a5; background: rgba(127, 29, 29, 0.4); }
  .sb-importance-badge[data-importance="high"] { color: #fbbf24; background: rgba(120, 53, 15, 0.4); }
  .sb-importance-badge[data-importance="medium"] { color: #67e8f9; background: rgba(14, 116, 144, 0.3); }
  .sb-importance-badge[data-importance="low"] { color: #94a3b8; background: rgba(51, 65, 85, 0.4); }

  .sb-amenity-list { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
  .sb-amenity-chip { font-size: 10px; color: #94a3b8; background: rgba(30, 41, 59, 0.6); border-radius: 4px; padding: 2px 6px; }

  .sb-good { color: #4ade80; font-weight: 700; flex-shrink: 0; width: 12px; text-align: center; }
  .sb-bad { color: #f87171; font-weight: 700; flex-shrink: 0; width: 12px; text-align: center; }
  .sb-partial { color: #fbbf24; font-weight: 700; flex-shrink: 0; width: 12px; text-align: center; }
  .sb-neutral { color: #64748b; font-weight: 700; flex-shrink: 0; width: 12px; text-align: center; }

  .sb-empty { font-size: 11px; color: #64748b; padding: 6px 0; }

  .sb-narrative-item { display: flex; align-items: flex-start; gap: 6px; font-size: 11px; color: #e2e8f0; margin-bottom: 4px; line-height: 1.4; }
  .sb-narrative-item:last-child { margin-bottom: 0; }
  .sb-narrative-strength { }
  .sb-narrative-weakness { }

  .sb-header-actions { display: flex; align-items: center; gap: 6px; }
  .sb-dev-btn { border: 1px solid #334155; border-radius: 4px; background: transparent; color: #475569; font-size: 10px; font-weight: 700; padding: 2px 6px; cursor: pointer; letter-spacing: 0.5px; transition: color 0.15s, border-color 0.15s, background 0.15s; }
  .sb-dev-btn:hover { color: #94a3b8; border-color: #475569; }
  .sb-dev-btn-on { color: #67e8f9; border-color: #0e7490; background: rgba(14, 116, 144, 0.15); }

  .sb-dev-toggle-mini { display: block; margin-top: 6px; border: 1px solid #334155; border-radius: 6px; background: rgba(2, 6, 23, 0.85); color: #475569; font-size: 10px; font-weight: 700; padding: 4px 10px; cursor: pointer; letter-spacing: 0.5px; transition: color 0.15s; }
  .sb-dev-toggle-mini:hover { color: #94a3b8; }

  .sb-dev { padding-top: 2px; }
  .sb-dev-block { margin-bottom: 10px; border: 1px solid #1e293b; border-radius: 8px; padding: 8px 10px; background: rgba(15, 23, 42, 0.4); }
  .sb-dev-block:last-child { margin-bottom: 0; }
  .sb-dev-block-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .sb-dev-block-title { font-size: 11px; font-weight: 700; color: #67e8f9; }
  .sb-dev-refresh { border: none; border-radius: 4px; background: #0e7490; color: #ecfeff; padding: 2px 8px; font-size: 10px; cursor: pointer; }
  .sb-dev-grid { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; font-size: 11px; color: #cbd5e1; }
  .sb-dev-mono { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 10px; word-break: break-all; }

  .sb-dev-listing { margin-top: 6px; border: 1px solid #1e293b; border-radius: 6px; padding: 6px 8px; background: rgba(15, 23, 42, 0.5); }
  .sb-dev-listing-title { display: block; font-size: 11px; font-weight: 700; color: #a5f3fc; margin-bottom: 4px; }
  .sb-dev-field-grid { display: grid; gap: 3px; }
  .sb-dev-field-row { display: grid; grid-template-columns: 80px 1fr; gap: 6px; font-size: 11px; }
  .sb-dev-field-key { color: #64748b; }
  .sb-dev-field-val { color: #e2e8f0; word-break: break-word; display: flex; flex-direction: column; gap: 1px; }
  .sb-dev-field-source { color: #7dd3fc; font-size: 10px; opacity: 0.75; font-style: italic; }
  .sb-dev-null { color: #fbbf24; }
`;

export type ContentScriptOptions = {
  siteName: string;
  detailPathPattern: RegExp;
};

export async function mountContentScriptUi(
  ctx: ContentScriptContext,
  extractor: ListingExtractor,
  options: ContentScriptOptions,
): Promise<void> {
  console.log(`[PropertyScout] Content script loaded on ${options.siteName}`);

  extractor.start();

  let sidebarRoot: Root | null = null;
  let listings: ListingData[] = extractor.getListings();
  let diagnostics: ExtractionDiagnostics = extractor.getDiagnostics();
  let lastPathname = window.location.pathname;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let sidebarKey = 0;

  const rerenderSidebar = () => {
    if (!sidebarRoot) return;
    const preferredListing = listings.find((l) => l.lat != null && l.lng != null) ?? listings[0] ?? null;
    const listingData: ListingData = preferredListing ?? { address: "", propertyType: null, description: null, lat: null, lng: null, mlsNumber: null };
    sidebarRoot.render(
      createElement(Sidebar, {
        listingData,
        listings,
        diagnostics,
        onRefresh: () => runRefresh("manual"),
        key: sidebarKey,
      }),
    );
  };

  const runRefresh = (reason: string) => {
    const refreshResult = extractor.refreshFromDomWithDiagnostics();
    listings = refreshResult.listings;
    diagnostics = refreshResult.diagnostics;
    rerenderSidebar();
    console.debug("[PropertyScout] Refreshed", {
      reason,
      listingCount: listings.length,
      pageType: diagnostics.pageType,
    });
  };

  const unsubscribe = extractor.subscribe((next) => {
    listings = next;
    diagnostics = extractor.getDiagnostics();
    rerenderSidebar();
  });

  const scheduleRefresh = (reason: string) => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      runRefresh(reason);
    }, REFRESH_DEBOUNCE_MS);
  };

  const removeStaleHosts = () => {
    const staleHosts = [...document.querySelectorAll<HTMLElement>(HOST_SELECTOR)];
    if (!staleHosts.length) return;
    for (const host of staleHosts) host.remove();
    console.info("[PropertyScout] Removed stale host(s)", { count: staleHosts.length });
  };

  removeStaleHosts();

  const sidebarUi = await createShadowRootUi(ctx, {
    name: "property-scout-sidebar",
    position: "inline",
    anchor: "html",
    append: "last",
    css: SIDEBAR_CSS,
    onMount: (container, _shadow, shadowHost) => {
      shadowHost.id = "property-scout-sidebar-host";
      shadowHost.dataset.propertyScoutPane = "sidebar";
      shadowHost.style.cssText = "position: fixed !important; right: 14px !important; top: 14px !important; z-index: 2147483647 !important; pointer-events: none !important; width: auto !important; height: auto !important; display: block !important;";

      const mountNode = document.createElement("div");
      mountNode.style.pointerEvents = "auto";
      container.appendChild(mountNode);
      sidebarRoot?.unmount();
      sidebarRoot = createRoot(mountNode);
      rerenderSidebar();
      console.info("[PropertyScout] Sidebar mounted");
      return sidebarRoot;
    },
    onRemove: (mountedRoot) => {
      mountedRoot?.unmount();
      sidebarRoot = null;
      console.info("[PropertyScout] Sidebar unmounted");
    },
  });

  sidebarUi.autoMount();

  runRefresh("initial");

  const observer = new MutationObserver(() => {
    scheduleRefresh("mutation");

    if (window.location.pathname !== lastPathname) {
      lastPathname = window.location.pathname;
      sidebarKey++;
      sidebarUi.autoMount();
      scheduleRefresh("route-change");
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  const handlePopState = () => scheduleRefresh("popstate");
  const handleHashChange = () => scheduleRefresh("hashchange");
  window.addEventListener("popstate", handlePopState);
  window.addEventListener("hashchange", handleHashChange);

  window.addEventListener("beforeunload", () => {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    observer.disconnect();
    window.removeEventListener("popstate", handlePopState);
    window.removeEventListener("hashchange", handleHashChange);
    unsubscribe();
  });
}
