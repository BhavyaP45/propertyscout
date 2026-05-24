import { defineContentScript } from "wxt/utils/define-content-script";
import { ZoloListingExtractor } from "../lib/extract-zolo";
import { mountContentScriptUi } from "../lib/content-script-ui";

export default defineContentScript({
  matches: ["*://*.zolo.ca/*"],
  runAt: "document_start",
  cssInjectionMode: "ui",
  async main(ctx) {
    const extractor = new ZoloListingExtractor();
    await mountContentScriptUi(ctx, extractor, {
      siteName: "zolo.ca",
      detailPathPattern: /^\/(real-estate|listing|homes)\//,
    });
  },
});
