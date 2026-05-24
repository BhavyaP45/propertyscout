import { defineContentScript } from "wxt/utils/define-content-script";
import { ZillowListingExtractor } from "../lib/extract-zillow";
import { mountContentScriptUi } from "../lib/content-script-ui";

export default defineContentScript({
  matches: ["*://*.zillow.com/*"],
  runAt: "document_start",
  cssInjectionMode: "ui",
  async main(ctx) {
    const extractor = new ZillowListingExtractor();
    await mountContentScriptUi(ctx, extractor, {
      siteName: "zillow.com",
      detailPathPattern: /\/homedetails\//,
    });
  },
});
