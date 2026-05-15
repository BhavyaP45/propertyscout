import { defineContentScript } from "wxt/utils/define-content-script";

export default defineContentScript({
  matches: ["*://*.realtor.ca/*"],
  async main() {
    console.log("[PropertyScout] Content script loaded on realtor.ca");
  },
});
