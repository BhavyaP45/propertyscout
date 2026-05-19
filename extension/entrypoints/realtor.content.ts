import { createElement } from "react";
import { defineContentScript } from "wxt/utils/define-content-script";
import { createRoot, type Root } from "react-dom/client";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { AmenityDebugPanel } from "../components/AmenityDebugPanel";
import { DebugPanel } from "../components/DebugPanel";
import { ScoreButton } from "../components/ScoreButton";
import { ScorePanel } from "../components/ScorePanel";
import { WaypointDebugPanel } from "../components/WaypointDebugPanel";
import { RealtorListingExtractor, type ExtractionDiagnostics } from "../lib/extract";
import type { ListingData } from "../types/listing";
import type { ScoreResult } from "../types/score";
import "../assets/realtor-ui.css";

const DEBUG_HOST_ID = "property-scout-debug-pane-host";
const AMENITY_HOST_ID = "property-scout-amenity-pane-host";
const WAYPOINT_HOST_ID = "property-scout-waypoint-pane-host";
const SCORE_HOST_ID = "property-scout-score-host";
const HOST_SELECTOR = `[data-property-scout-pane]`;
const REFRESH_DEBOUNCE_MS = 180;

export default defineContentScript({
  matches: ["*://*.realtor.ca/*"],
  runAt: "document_start",
  cssInjectionMode: "ui",
  async main(ctx) {
    console.log("[PropertyScout] Content script loaded on realtor.ca");

    const extractor = new RealtorListingExtractor();
    extractor.start();

    let root: Root | null = null;
    let amenityRoot: Root | null = null;
    let waypointRoot: Root | null = null;
    let scoreRoot: Root | null = null;
    let currentScoreResult: ScoreResult | null = null;
    let listings: ListingData[] = extractor.getListings();
    let diagnostics: ExtractionDiagnostics = extractor.getDiagnostics();
    let lastPathname = window.location.pathname;
    let lastSearch = window.location.search;
    let lastHash = window.location.hash;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const rerender = () => {
      if (root) {
        root.render(
          createElement(DebugPanel, {
            listings,
            diagnostics,
            onRefresh: () => {
              runRefresh("manual");
            },
          }),
        );
      }

      if (amenityRoot) {
        const preferredListing = listings.find((listing) => listing.lat != null && listing.lng != null) ?? listings[0] ?? null;
        amenityRoot.render(
          createElement(AmenityDebugPanel, {
            lat: preferredListing?.lat ?? null,
            lng: preferredListing?.lng ?? null,
          }),
        );
      }

      if (waypointRoot) {
        const preferredListing = listings.find((listing) => listing.lat != null && listing.lng != null) ?? listings[0] ?? null;
        waypointRoot.render(
          createElement(WaypointDebugPanel, {
            lat: preferredListing?.lat ?? null,
            lng: preferredListing?.lng ?? null,
          }),
        );
      }

      if (scoreRoot) {
        const preferredListing = listings.find((listing) => listing.lat != null && listing.lng != null) ?? listings[0] ?? null;
        const listingData: ListingData = preferredListing ?? { address: "", propertyType: null, description: null, lat: null, lng: null, mlsNumber: null };
        scoreRoot.render(
          createElement("div", { className: "pss-wrap" },
            createElement(ScoreButton, {
              listingData,
              onScored: (result: ScoreResult) => {
                currentScoreResult = result;
                rerender();
              },
              onError: () => {},
            }),
            currentScoreResult ? createElement(ScorePanel, { result: currentScoreResult }) : null,
          ),
        );
      }
    };

    const runRefresh = (reason: string) => {
      const refreshResult = extractor.refreshFromDomWithDiagnostics();
      listings = refreshResult.listings;
      diagnostics = refreshResult.diagnostics;
      rerender();
      console.debug("[PropertyScout] Debug pane refreshed", {
        reason,
        listingCount: listings.length,
        pageType: diagnostics.pageType,
        sourceCounts: diagnostics.sourceCounts,
      });
    };

    const unsubscribe = extractor.subscribe((next) => {
      listings = next;
      diagnostics = extractor.getDiagnostics();
      rerender();
    });

    const scheduleRefresh = (reason: string) => {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
      }
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        runRefresh(reason);
      }, REFRESH_DEBOUNCE_MS);
    };

    const removeStaleHosts = () => {
      const staleHosts = [...document.querySelectorAll<HTMLElement>(HOST_SELECTOR)];
      if (!staleHosts.length) return;

      for (const host of staleHosts) {
        host.remove();
      }
      console.info("[PropertyScout] Removed stale debug pane host(s)", {
        count: staleHosts.length,
      });
    };

    removeStaleHosts();

    const ui = await createShadowRootUi(ctx, {
      name: "property-scout-debug-panel",
      position: "inline",
      anchor: "html",
      append: "last",
      css: `
        .ps-wrap { width: 72px; pointer-events: auto; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
        .ps-badge { border: 1px solid #334155; background: rgba(15, 23, 42, 0.92); color: #f8fafc; border-radius: 999px; padding: 8px 12px; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 18px rgba(0,0,0,.35); }
        .ps-panel { margin-top: 8px; width: 350px; max-height: 70vh; overflow-y: auto; border: 1px solid #334155; border-radius: 10px; background: rgba(2, 6, 23, 0.93); color: #f8fafc; padding: 12px; box-shadow: 0 18px 30px rgba(0,0,0,.45); }
        .ps-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; font-size: 12px; font-weight: 600; }
        .ps-meta { margin: 3px 0 0; color: #cbd5e1; font-size: 11px; font-weight: 500; }
        .ps-refresh { border: none; border-radius: 6px; background: #0e7490; color: #ecfeff; padding: 4px 8px; font-size: 11px; cursor: pointer; }
        .ps-diagnostics { margin-bottom: 10px; border: 1px solid #334155; border-radius: 8px; padding: 8px; background: rgba(15, 23, 42, 0.55); }
        .ps-diag-title { margin: 0 0 6px; color: #bae6fd; font-size: 11px; font-weight: 700; }
        .ps-diag-grid { display: grid; grid-template-columns: 1fr auto; gap: 3px 8px; font-size: 11px; color: #e2e8f0; }
        .ps-list { display: grid; gap: 8px; }
        .ps-card { border: 1px solid #334155; background: rgba(15, 23, 42, 0.75); border-radius: 8px; padding: 8px; }
        .ps-card-title { margin-bottom: 8px; font-size: 11px; font-weight: 700; color: #67e8f9; }
        .ps-grid { display: grid; gap: 4px; }
        .ps-row { display: grid; grid-template-columns: 95px 1fr; gap: 8px; }
        .ps-key { color: #94a3b8; }
        .ps-val { color: #f8fafc; word-break: break-word; display: flex; flex-direction: column; gap: 2px; }
        .ps-source { color: #7dd3fc; font-size: 10px; opacity: 0.85; font-style: italic; }
        .ps-null { color: #fbbf24; }
        .ps-empty { border: 1px solid #334155; background: rgba(15, 23, 42, 0.75); border-radius: 8px; padding: 8px; color: #cbd5e1; }
      `,
      onMount: (container, _shadow, shadowHost) => {
        shadowHost.id = DEBUG_HOST_ID;
        shadowHost.dataset.propertyScoutPane = "debug";
        shadowHost.style.position = "fixed";
        shadowHost.style.right = "14px";
        shadowHost.style.bottom = "14px";
        shadowHost.style.zIndex = "2147483647";
        shadowHost.style.pointerEvents = "none";

        const mountNode = document.createElement("div");
        mountNode.style.pointerEvents = "auto";
        container.appendChild(mountNode);
        root?.unmount();
        root = createRoot(mountNode);
        runRefresh("mount");
        console.info("[PropertyScout] Debug panel mounted");
        return root;
      },
      onRemove: (mountedRoot) => {
        mountedRoot?.unmount();
        root = null;
        console.info("[PropertyScout] Debug panel unmounted");
      },
    });

    const amenityUi = await createShadowRootUi(ctx, {
      name: "property-scout-amenity-debug-panel",
      position: "inline",
      anchor: "html",
      append: "last",
      css: `
        .psa-wrap { width: 84px; pointer-events: auto; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
        .psa-badge { border: 1px solid #334155; background: rgba(15, 23, 42, 0.92); color: #f8fafc; border-radius: 999px; padding: 8px 12px; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 18px rgba(0,0,0,.35); }
        .psa-panel { margin-top: 8px; width: 380px; max-height: 70vh; overflow-y: auto; border: 1px solid #334155; border-radius: 10px; background: rgba(2, 6, 23, 0.93); color: #f8fafc; padding: 12px; box-shadow: 0 18px 30px rgba(0,0,0,.45); }
        .psa-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
        .psa-title { margin: 0; font-size: 12px; font-weight: 700; color: #a5f3fc; }
        .psa-subtitle { margin: 3px 0 0; color: #cbd5e1; font-size: 11px; }
        .psa-fetch { border: none; border-radius: 6px; background: #0e7490; color: #ecfeff; padding: 6px 10px; font-size: 11px; cursor: pointer; }
        .psa-fetch:disabled { opacity: 0.55; cursor: not-allowed; }
        .psa-mode-group { margin: 0 0 10px; border: 1px solid #334155; border-radius: 8px; padding: 8px; background: rgba(15, 23, 42, 0.5); }
        .psa-legend { padding: 0 4px; font-size: 11px; color: #bae6fd; }
        .psa-mode-row { display: flex; gap: 10px; }
        .psa-mode-option { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #e2e8f0; }
        .psa-results { display: grid; gap: 8px; }
        .psa-category { border: 1px solid #334155; border-radius: 8px; background: rgba(15, 23, 42, 0.75); }
        .psa-category-toggle { width: 100%; display: flex; align-items: center; justify-content: space-between; border: none; background: transparent; color: #f8fafc; padding: 8px; font-size: 12px; cursor: pointer; text-align: left; }
        .psa-category-body { border-top: 1px solid #334155; padding: 8px; display: grid; gap: 8px; }
        .psa-select-label { display: grid; gap: 4px; font-size: 11px; color: #cbd5e1; }
        .psa-select { border: 1px solid #475569; border-radius: 6px; background: rgba(15, 23, 42, 0.9); color: #f8fafc; padding: 5px 7px; font-size: 11px; }
        .psa-amenity-details { border: 1px solid #334155; border-radius: 6px; padding: 8px; background: rgba(30, 41, 59, 0.45); }
        .psa-name { margin: 0 0 4px; font-size: 12px; font-weight: 700; color: #67e8f9; }
        .psa-meta { margin: 0; font-size: 11px; color: #e2e8f0; }
        .psa-empty { margin: 0; font-size: 11px; color: #94a3b8; }
        .psa-error { margin: 0; font-size: 11px; color: #fca5a5; }
        .psa-status { font-size: 10px; color: #fbbf24; }
      `,
      onMount: (container, _shadow, shadowHost) => {
        shadowHost.id = AMENITY_HOST_ID;
        shadowHost.dataset.propertyScoutPane = "amenity";
        shadowHost.style.position = "fixed";
        shadowHost.style.right = "398px";
        shadowHost.style.bottom = "14px";
        shadowHost.style.zIndex = "2147483647";
        shadowHost.style.pointerEvents = "none";

        const mountNode = document.createElement("div");
        mountNode.style.pointerEvents = "auto";
        container.appendChild(mountNode);
        amenityRoot?.unmount();
        amenityRoot = createRoot(mountNode);
        rerender();
        console.info("[PropertyScout] Amenity debug panel mounted");
        return amenityRoot;
      },
      onRemove: (mountedRoot) => {
        mountedRoot?.unmount();
        amenityRoot = null;
        console.info("[PropertyScout] Amenity debug panel unmounted");
      },
    });

    const waypointUi = await createShadowRootUi(ctx, {
      name: "property-scout-waypoint-debug-panel",
      position: "inline",
      anchor: "html",
      append: "last",
      css: `
        .psw-wrap { width: 84px; pointer-events: auto; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
        .psw-badge { border: 1px solid #334155; background: rgba(15, 23, 42, 0.92); color: #f8fafc; border-radius: 999px; padding: 8px 12px; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 18px rgba(0,0,0,.35); }
        .psw-panel { margin-top: 8px; width: 350px; max-height: 70vh; overflow-y: auto; border: 1px solid #334155; border-radius: 10px; background: rgba(2, 6, 23, 0.93); color: #f8fafc; padding: 12px; box-shadow: 0 18px 30px rgba(0,0,0,.45); }
        .psw-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
        .psw-title { margin: 0; font-size: 12px; font-weight: 700; color: #a5f3fc; }
        .psw-subtitle { margin: 3px 0 0; color: #cbd5e1; font-size: 11px; }
        .psw-fetch { border: none; border-radius: 6px; background: #0e7490; color: #ecfeff; padding: 6px 10px; font-size: 11px; cursor: pointer; }
        .psw-fetch:disabled { opacity: 0.55; cursor: not-allowed; }
        .psw-results { display: grid; gap: 8px; }
        .psw-card { border: 1px solid #334155; border-radius: 8px; background: rgba(15, 23, 42, 0.75); padding: 8px; }
        .psw-card-header { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; flex-wrap: wrap; }
        .psw-stars { color: #fbbf24; font-size: 11px; letter-spacing: 1px; }
        .psw-label { font-size: 12px; font-weight: 700; color: #67e8f9; }
        .psw-type { font-size: 10px; color: #94a3b8; background: rgba(51, 65, 85, 0.6); border-radius: 4px; padding: 1px 5px; }
        .psw-meta { margin: 2px 0 0; font-size: 11px; color: #e2e8f0; }
        .psw-warn { margin: 2px 0 0; font-size: 11px; color: #fbbf24; }
        .psw-empty { margin: 0; font-size: 11px; color: #94a3b8; }
        .psw-error { margin: 0 0 8px; font-size: 11px; color: #fca5a5; }
      `,
      onMount: (container, _shadow, shadowHost) => {
        shadowHost.id = WAYPOINT_HOST_ID;
        shadowHost.dataset.propertyScoutPane = "waypoint";
        shadowHost.style.position = "fixed";
        shadowHost.style.right = "796px";
        shadowHost.style.bottom = "14px";
        shadowHost.style.zIndex = "2147483647";
        shadowHost.style.pointerEvents = "none";

        const mountNode = document.createElement("div");
        mountNode.style.pointerEvents = "auto";
        container.appendChild(mountNode);
        waypointRoot?.unmount();
        waypointRoot = createRoot(mountNode);
        rerender();
        console.info("[PropertyScout] Waypoint debug panel mounted");
        return waypointRoot;
      },
      onRemove: (mountedRoot) => {
        mountedRoot?.unmount();
        waypointRoot = null;
        console.info("[PropertyScout] Waypoint debug panel unmounted");
      },
    });

    const scoreUi = await createShadowRootUi(ctx, {
      name: "property-scout-score-panel",
      position: "inline",
      anchor: "html",
      append: "last",
      css: `
        .pss-wrap { pointer-events: auto; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
        .pss-btn { border: none; border-radius: 8px; background: #0e7490; color: #ecfeff; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,.25); }
        .pss-btn:disabled { opacity: 0.55; cursor: not-allowed; }
        .pss-btn-loading { animation: pss-pulse 1.5s ease-in-out infinite; }
        @keyframes pss-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 0.85; } }
        .pss-panel { margin-top: 8px; width: 320px; border: 1px solid #334155; border-radius: 10px; background: rgba(2, 6, 23, 0.95); color: #f8fafc; padding: 0; box-shadow: 0 18px 30px rgba(0,0,0,.45); overflow: hidden; }
        .pss-panel-header { width: 100%; display: flex; align-items: center; justify-content: space-between; border: none; background: transparent; color: #f8fafc; padding: 10px 12px; font-size: 14px; font-weight: 700; cursor: pointer; }
        .pss-score-label { color: #a5f3fc; }
        .pss-collapse-toggle { color: #94a3b8; font-size: 16px; }
        .pss-bar-track { height: 4px; background: #1e293b; }
        .pss-bar-fill { height: 100%; border-radius: 2px; transition: width 0.3s ease; }
        .pss-detail { padding: 10px 12px; }
        .pss-section { margin-bottom: 10px; }
        .pss-section:last-child { margin-bottom: 0; }
        .pss-section-title { margin: 0 0 6px; font-size: 11px; font-weight: 700; color: #bae6fd; }
        .pss-item { margin: 0 0 3px; font-size: 11px; color: #e2e8f0; }
        .pss-good { color: #4ade80; font-weight: 700; }
        .pss-bad { color: #f87171; font-weight: 700; }
        .pss-partial { color: #fbbf24; font-weight: 700; }
        .pss-neutral { color: #94a3b8; font-weight: 700; }
        .pss-empty { margin: 0; font-size: 11px; color: #94a3b8; }
      `,
      onMount: (container, _shadow, shadowHost) => {
        shadowHost.id = SCORE_HOST_ID;
        shadowHost.dataset.propertyScoutPane = "score";
        shadowHost.style.position = "fixed";
        shadowHost.style.right = "14px";
        shadowHost.style.top = "14px";
        shadowHost.style.zIndex = "2147483647";
        shadowHost.style.pointerEvents = "none";

        const mountNode = document.createElement("div");
        mountNode.style.pointerEvents = "auto";
        container.appendChild(mountNode);
        scoreRoot?.unmount();
        scoreRoot = createRoot(mountNode);
        rerender();
        console.info("[PropertyScout] Score panel mounted");
        return scoreRoot;
      },
      onRemove: (mountedRoot) => {
        mountedRoot?.unmount();
        scoreRoot = null;
        console.info("[PropertyScout] Score panel unmounted");
      },
    });

    ui.autoMount();
    amenityUi.autoMount();
    waypointUi.autoMount();
    scoreUi.autoMount();
    runRefresh("initial");

    const observer = new MutationObserver(() => {
      scheduleRefresh("mutation");

      if (
        window.location.pathname !== lastPathname ||
        window.location.search !== lastSearch ||
        window.location.hash !== lastHash
      ) {
        lastPathname = window.location.pathname;
        lastSearch = window.location.search;
        lastHash = window.location.hash;
        currentScoreResult = null;
        ui.autoMount();
        amenityUi.autoMount();
        waypointUi.autoMount();
        scoreUi.autoMount();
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
  },
});
