import { defineBackground } from "wxt/utils/define-background";
import { getAuthToken, setAuthToken } from "../lib/auth";
import type { ExtensionMessage } from "../lib/messages";

export default defineBackground(() => {
  chrome.runtime.onMessageExternal.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "AUTH_TOKEN" && typeof message.token === "string") {
      void setAuthToken(message.token).then(() => sendResponse({ success: true }));
      return true;
    }
    return false;
  });

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "GET_AUTH_STATUS") {
      void getAuthToken().then((token) => sendResponse({ authenticated: !!token }));
      return true;
    }
    return false;
  });
});
