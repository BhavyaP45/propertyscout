import { createElement } from "react";
import { defineContentScript } from "wxt/utils/define-content-script";
import { createRoot, type Root } from "react-dom/client";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { Sidebar } from "../components/Sidebar";
import { RealtorListingExtractor, type ExtractionDiagnostics } from "../lib/extract";
import type { ListingData } from "../types/listing";
import "../assets/realtor-ui.css";

const __PS_DEBUG__ = false;

const HOST_SELECTOR = `[data-property-scout-pane]`;
const REFRESH_DEBOUNCE_MS = 180;

const SIDEBAR_CSS = `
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

  /* --- Float wrap & CTA --- */
  .sb-float-wrap { pointer-events: auto; font-family: 'Outfit', sans-serif; }
  .sb-score-btn {
    border: none; border-radius: 12px; background: #FF8A29; color: #fff;
    padding: 11px 24px; font-size: 14px; font-weight: 600; cursor: pointer;
    box-shadow: 0 4px 14px rgba(26,22,37,.15); font-family: 'Outfit', sans-serif;
    transition: background 0.15s, transform 0.1s;
  }
  .sb-score-btn:hover:not(:disabled) { background: #CC6400; }
  .sb-score-btn:active:not(:disabled) { transform: scale(0.96); }
  .sb-score-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .sb-pulse { animation: sb-pulse-anim 1.5s ease-in-out infinite; }
  @keyframes sb-pulse-anim { 0%, 100% { opacity: 0.55; } 50% { opacity: 0.85; } }
  .sb-error-toast { margin-top: 6px; font-size: 11px; color: #fca5a5; background: rgba(15, 23, 42, 0.9); border: 1px solid #7f1d1d; border-radius: 6px; padding: 6px 10px; max-width: 220px; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
  .sb-address-hint { margin-top: 4px; font-size: 11px; color: #94a3b8; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
  .sb-address { font-size: 12px; color: #cbd5e1; margin-top: 6px; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

  /* --- Collapsed tab --- */
  .sb-tab {
    display: flex; align-items: baseline; gap: 3px; border: none;
    border-left: 3px solid #FF8A29; border-radius: 0 14px 14px 0;
    background: #FEFEFE; color: #1A1625;
    padding: 10px 14px 10px 12px; cursor: pointer;
    box-shadow: 0 4px 14px rgba(26,22,37,.1);
    font-family: 'Outfit', sans-serif; transition: transform 0.15s; pointer-events: auto;
  }
  .sb-tab:hover { transform: translateX(-2px); }
  .sb-tab-score { font-size: 20px; font-weight: 800; color: #1A1625; font-family: 'Bricolage Grotesque', sans-serif; }
  .sb-tab-label { font-size: 11px; color: #9C98B0; font-weight: 500; }

  /* --- Panel shell --- */
  .sb-panel {
    width: 360px; max-height: calc(100vh - 28px); display: flex; flex-direction: column;
    border: 0.5px solid #E8E6EF; border-radius: 16px;
    background: #FEFEFE; color: #1A1625;
    box-shadow: 0 20px 40px rgba(26,22,37,.12);
    font-family: 'Outfit', sans-serif; overflow: hidden; pointer-events: auto;
  }
  .sb-panel-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 14px; border-bottom: 0.5px solid #E8E6EF;
  }
  .sb-panel-title {
    font-size: 16px; font-weight: 800; color: #1A1625;
    font-family: 'Bricolage Grotesque', sans-serif; letter-spacing: -0.5px;
  }
  .sb-title-accent { color: #FF8A29; }
  .sb-close {
    border: none; background: transparent; color: #9C98B0;
    cursor: pointer; padding: 2px; line-height: 0; display: flex; align-items: center;
  }
  .sb-close:hover { color: #1A1625; }

  /* --- Score display (arc gauge) --- */
  .sb-score-section {
    padding: 16px 14px 14px; border-bottom: 0.5px solid #E8E6EF;
    display: flex; flex-direction: column; align-items: center;
  }
  .sb-arc-wrap { position: relative; width: 160px; height: 96px; }
  .sb-arc-svg { width: 100%; height: auto; display: block; }
  .sb-arc-fill { transition: stroke-dashoffset 0.7s cubic-bezier(.4,0,.2,1); }
  .sb-arc-label {
    position: absolute; bottom: 10px; left: 0; right: 0;
    display: flex; align-items: baseline; justify-content: center; gap: 2px;
  }
  .sb-score-big {
    font-size: 36px; font-weight: 800; line-height: 1; color: #1A1625;
    font-family: 'Bricolage Grotesque', sans-serif; letter-spacing: -1.5px;
  }
  .sb-score-of { font-size: 12px; color: #9C98B0; font-weight: 400; }
  .sb-rescore {
    margin-top: 10px;
    border: 1.5px solid #E8E6EF; border-radius: 8px; background: transparent;
    color: #64607A; padding: 4px 14px; font-size: 11px; font-weight: 500;
    cursor: pointer; font-family: 'Outfit', sans-serif;
    transition: color 0.15s, border-color 0.15s, background 0.15s;
  }
  .sb-rescore:hover:not(:disabled) { background: #F4F3F8; border-color: #C4B5FD; color: #8B5CF6; }
  .sb-rescore:disabled { opacity: 0.5; cursor: not-allowed; }

  /* --- Body & sections --- */
  .sb-body { overflow-y: auto; padding: 6px 14px 14px; flex: 1; }
  .sb-section { margin-bottom: 18px; position: relative; }
  .sb-section:last-child { margin-bottom: 0; }
  .sb-section-header {
    display: flex; align-items: baseline; justify-content: space-between;
    margin-bottom: 10px; padding-bottom: 6px;
    border-bottom: 1.5px solid #E8E6EF;
  }
  .sb-section-title {
    font-size: 13px; font-weight: 700; color: #1A1625;
    font-family: 'Bricolage Grotesque', sans-serif; letter-spacing: -0.3px;
  }
  .sb-section-score {
    font-size: 12px; font-weight: 600; color: #FF8A29;
    font-family: 'Bricolage Grotesque', sans-serif;
  }

  /* --- Data rows (waypoints & amenities) --- */
  .sb-row {
    border: none; border-radius: 0;
    background: transparent; padding: 7px 0 7px 10px; margin-bottom: 0;
    border-left: 2px solid #E8E6EF;
    transition: border-color 0.15s;
  }
  .sb-row:hover { border-left-color: #C4B5FD; }
  .sb-row + .sb-row { margin-top: 2px; }
  .sb-row:last-child { margin-bottom: 0; }
  .sb-row-main { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; }
  .sb-row-label {
    flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    color: #1A1625; font-weight: 500;
  }
  .sb-row-details { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 3px; font-size: 11px; color: #64607A; }
  .sb-sep { color: #D4D1DE; font-size: 10px; }
  .sb-muted { color: #9C98B0; }
  .sb-error-text { color: #CC6400; }

  /* --- Badges & chips --- */
  .sb-type-badge {
    font-size: 9px; color: #9C98B0; background: transparent;
    border: 1px solid #E8E6EF; border-radius: 4px; padding: 0px 5px; flex-shrink: 0;
    text-transform: uppercase; letter-spacing: 0.06em; font-weight: 500;
  }
  .sb-importance-badge {
    font-size: 9px; border-radius: 4px; padding: 0px 5px; flex-shrink: 0;
    font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
  }
  .sb-importance-badge[data-importance="critical"] { color: #CC6400; background: #FFF3E5; }
  .sb-importance-badge[data-importance="high"] { color: #CC6400; background: #FFF3E5; }
  .sb-importance-badge[data-importance="medium"] { color: #5B21B6; background: #F0EAFE; }
  .sb-importance-badge[data-importance="low"] { color: #9C98B0; background: transparent; border: 1px solid #E8E6EF; }
  .sb-amenity-list { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 4px; }
  .sb-amenity-chip {
    font-size: 10px; color: #64607A; background: #F4F3F8;
    border: none; border-radius: 4px; padding: 2px 6px;
  }

  /* --- Status indicators --- */
  .sb-good { color: #1A8F55; flex-shrink: 0; width: 16px; display: flex; align-items: center; }
  .sb-bad { color: #CC6400; flex-shrink: 0; width: 16px; display: flex; align-items: center; }
  .sb-partial { color: #FF8A29; flex-shrink: 0; width: 16px; display: flex; align-items: center; }
  .sb-neutral { color: #9C98B0; flex-shrink: 0; width: 16px; display: flex; align-items: center; }
  .sb-empty { font-size: 11px; color: #9C98B0; padding: 6px 0; }

  /* --- Strength/weakness callouts --- */
  .sb-narrative-item {
    display: flex; align-items: flex-start; gap: 8px;
    font-size: 12px; font-weight: 400; line-height: 1.45;
    border-radius: 0; padding: 6px 0 6px 10px; margin-bottom: 0;
    border-left: 2.5px solid transparent;
  }
  .sb-narrative-item + .sb-narrative-item { margin-top: 1px; }
  .sb-narrative-item:last-child { margin-bottom: 0; }
  .sb-narrative-item svg { flex-shrink: 0; margin-top: 2px; }
  .sb-narrative-strength {
    background: transparent; color: #1A1625;
    border-left-color: #3DD68C;
  }
  .sb-narrative-strength svg { color: #1A8F55; }
  .sb-narrative-weakness {
    background: transparent; color: #1A1625;
    border-left-color: #FF8A29;
  }
  .sb-narrative-weakness svg { color: #CC6400; }

  /* --- Header actions & DEV toggle --- */
  .sb-header-actions { display: flex; align-items: center; gap: 6px; }
  .sb-dev-btn {
    border: 2px solid #C4B5FD; border-radius: 12px; background: transparent;
    color: #8B5CF6; font-size: 10px; font-weight: 700; padding: 2px 8px;
    cursor: pointer; letter-spacing: 0.5px; font-family: 'Outfit', sans-serif;
    transition: color 0.15s, border-color 0.15s, background 0.15s;
  }
  .sb-dev-btn:hover { background: #F0EAFE; }
  .sb-dev-btn-on { color: #5B21B6; border-color: #8B5CF6; background: #F0EAFE; }
  .sb-dev-toggle-mini {
    display: block; margin-top: 6px;
    border: 2px solid #C4B5FD; border-radius: 12px;
    background: #FEFEFE; color: #8B5CF6;
    font-size: 10px; font-weight: 700; padding: 4px 10px;
    cursor: pointer; letter-spacing: 0.5px; font-family: 'Outfit', sans-serif;
    transition: color 0.15s, background 0.15s;
  }
  .sb-dev-toggle-mini:hover { background: #F0EAFE; }

  /* --- Dev panel --- */
  .sb-dev { padding-top: 2px; }
  .sb-dev-block {
    margin-bottom: 10px; border: 0.5px solid #E8E6EF; border-radius: 14px;
    padding: 8px 10px; background: #F4F3F8;
  }
  .sb-dev-block:last-child { margin-bottom: 0; }
  .sb-dev-block-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .sb-dev-block-title { font-size: 11px; font-weight: 700; color: #8B5CF6; font-family: 'Outfit', sans-serif; }
  .sb-dev-refresh {
    border: none; border-radius: 12px; background: #FF8A29; color: #fff;
    padding: 2px 8px; font-size: 10px; font-weight: 600; cursor: pointer;
    font-family: 'Outfit', sans-serif;
  }
  .sb-dev-grid { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; font-size: 11px; color: #64607A; }
  .sb-dev-mono { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 10px; word-break: break-all; }
  .sb-dev-listing {
    margin-top: 6px; border: 0.5px solid #E8E6EF; border-radius: 12px;
    padding: 6px 8px; background: #FEFEFE;
  }
  .sb-dev-listing-title { display: block; font-size: 11px; font-weight: 700; color: #8B5CF6; margin-bottom: 4px; }
  .sb-dev-field-grid { display: grid; gap: 3px; }
  .sb-dev-field-row { display: grid; grid-template-columns: 80px 1fr; gap: 6px; font-size: 11px; }
  .sb-dev-field-key { color: #9C98B0; }
  .sb-dev-field-val { color: #1A1625; word-break: break-word; display: flex; flex-direction: column; gap: 1px; }
  .sb-dev-field-source { color: #8B5CF6; font-size: 10px; opacity: 0.75; font-style: italic; }
  .sb-dev-null { color: #FF8A29; }
`;

export default defineContentScript({
  matches: ["*://*.realtor.ca/*"],
  runAt: "document_start",
  cssInjectionMode: "ui",
  async main(ctx) {
    console.log("[PropertyScout] Content script loaded on realtor.ca");

    // Inject Google Fonts so they're available inside Shadow DOM.
    // Runs at document_start — head may not exist yet, so defer until it does.
    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href = "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,700;12..96,800&family=Outfit:wght@300;400;500;600&display=swap";
    if (document.head) {
      document.head.appendChild(fontLink);
    } else {
      // head doesn't exist yet at document_start — wait for DOMContentLoaded
      document.addEventListener("DOMContentLoaded", () => {
        document.head?.appendChild(fontLink);
      }, { once: true });
    }

    const extractor = new RealtorListingExtractor();
    extractor.start();

    let sidebarRoot: Root | null = null;
    let listings: ListingData[] = extractor.getListings();
    let diagnostics: ExtractionDiagnostics = extractor.getDiagnostics();
    let lastPathname = window.location.pathname;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let sidebarKey = 0;

    // Debug panel state (only used when __PS_DEBUG__ is true)
    let debugRoot: Root | null = null;
    let amenityRoot: Root | null = null;
    let waypointRoot: Root | null = null;
    let DebugPanelComponent: typeof import("../components/DebugPanel").DebugPanel | null = null;
    let AmenityDebugPanelComponent: typeof import("../components/AmenityDebugPanel").AmenityDebugPanel | null = null;
    let WaypointDebugPanelComponent: typeof import("../components/WaypointDebugPanel").WaypointDebugPanel | null = null;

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

    const rerenderDebug = () => {
      if (!__PS_DEBUG__) return;

      if (debugRoot && DebugPanelComponent) {
        debugRoot.render(
          createElement(DebugPanelComponent, {
            listings,
            diagnostics,
            onRefresh: () => runRefresh("manual"),
          }),
        );
      }

      const preferredListing = listings.find((l) => l.lat != null && l.lng != null) ?? listings[0] ?? null;

      if (amenityRoot && AmenityDebugPanelComponent) {
        amenityRoot.render(
          createElement(AmenityDebugPanelComponent, {
            lat: preferredListing?.lat ?? null,
            lng: preferredListing?.lng ?? null,
          }),
        );
      }

      if (waypointRoot && WaypointDebugPanelComponent) {
        waypointRoot.render(
          createElement(WaypointDebugPanelComponent, {
            lat: preferredListing?.lat ?? null,
            lng: preferredListing?.lng ?? null,
          }),
        );
      }
    };

    const rerender = () => {
      rerenderSidebar();
      rerenderDebug();
    };

    const runRefresh = (reason: string) => {
      const refreshResult = extractor.refreshFromDomWithDiagnostics();
      listings = refreshResult.listings;
      diagnostics = refreshResult.diagnostics;
      rerender();
      console.debug("[PropertyScout] Refreshed", {
        reason,
        listingCount: listings.length,
        pageType: diagnostics.pageType,
      });
    };

    const unsubscribe = extractor.subscribe((next) => {
      listings = next;
      diagnostics = extractor.getDiagnostics();
      rerender();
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

    // --- Main sidebar UI ---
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

    // --- Debug panels (gated) ---
    let debugUi: Awaited<ReturnType<typeof createShadowRootUi>> | null = null;
    let amenityUi: Awaited<ReturnType<typeof createShadowRootUi>> | null = null;
    let waypointUi: Awaited<ReturnType<typeof createShadowRootUi>> | null = null;

    if (__PS_DEBUG__) {
      const { DebugPanel } = await import("../components/DebugPanel");
      const { AmenityDebugPanel } = await import("../components/AmenityDebugPanel");
      const { WaypointDebugPanel } = await import("../components/WaypointDebugPanel");
      DebugPanelComponent = DebugPanel;
      AmenityDebugPanelComponent = AmenityDebugPanel;
      WaypointDebugPanelComponent = WaypointDebugPanel;

      debugUi = await createShadowRootUi(ctx, {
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
          shadowHost.id = "property-scout-debug-pane-host";
          shadowHost.dataset.propertyScoutPane = "debug";
          shadowHost.style.position = "fixed";
          shadowHost.style.right = "14px";
          shadowHost.style.bottom = "14px";
          shadowHost.style.zIndex = "2147483647";
          shadowHost.style.pointerEvents = "none";

          const mountNode = document.createElement("div");
          mountNode.style.pointerEvents = "auto";
          container.appendChild(mountNode);
          debugRoot?.unmount();
          debugRoot = createRoot(mountNode);
          debugRoot.render(
            createElement(DebugPanel, { listings, diagnostics, onRefresh: () => runRefresh("manual") }),
          );
          return debugRoot;
        },
        onRemove: (mountedRoot) => { mountedRoot?.unmount(); debugRoot = null; },
      });

      amenityUi = await createShadowRootUi(ctx, {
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
          shadowHost.id = "property-scout-amenity-pane-host";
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
          const preferredListing = listings.find((l) => l.lat != null && l.lng != null) ?? listings[0] ?? null;
          amenityRoot.render(
            createElement(AmenityDebugPanel, { lat: preferredListing?.lat ?? null, lng: preferredListing?.lng ?? null }),
          );
          return amenityRoot;
        },
        onRemove: (mountedRoot) => { mountedRoot?.unmount(); amenityRoot = null; },
      });

      waypointUi = await createShadowRootUi(ctx, {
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
          shadowHost.id = "property-scout-waypoint-pane-host";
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
          const preferredListing = listings.find((l) => l.lat != null && l.lng != null) ?? listings[0] ?? null;
          waypointRoot.render(
            createElement(WaypointDebugPanel, { lat: preferredListing?.lat ?? null, lng: preferredListing?.lng ?? null }),
          );
          return waypointRoot;
        },
        onRemove: (mountedRoot) => { mountedRoot?.unmount(); waypointRoot = null; },
      });

      debugUi.autoMount();
      amenityUi.autoMount();
      waypointUi.autoMount();
    }

    runRefresh("initial");

    const observer = new MutationObserver(() => {
      scheduleRefresh("mutation");

      // Only reset sidebar state when navigating to a different listing (pathname change).
      // Search-param and hash changes happen frequently on realtor.ca during normal
      // page interaction and must NOT wipe the scoring state.
      if (window.location.pathname !== lastPathname) {
        lastPathname = window.location.pathname;
        sidebarKey++;
        sidebarUi.autoMount();
        if (__PS_DEBUG__) {
          debugUi?.autoMount();
          amenityUi?.autoMount();
          waypointUi?.autoMount();
        }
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
