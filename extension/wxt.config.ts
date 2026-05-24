import { defineConfig } from "wxt";

export default defineConfig({
  browser: "chrome",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Property Scout",
    description: "Personalised property scores on realtor.ca, Zillow, and Zolo",
    permissions: ["storage"],
    host_permissions: [
      "*://*.realtor.ca/*",
      "*://*.zillow.com/*",
      "*://*.zolo.ca/*",
      "https://nominatim.openstreetmap.org/*",
      "https://photon.komoot.io/*",
      "https://router.project-osrm.org/*",
      "http://localhost:3000/*",
      "http://localhost:8787/*",
      "http://localhost:8788/*",
      "http://127.0.0.1:8787/*",
      "http://127.0.0.1:8788/*",
      "https://*.workers.dev/*",
    ],
    externally_connectable: {
      matches: ["http://localhost:3000/*", "http://localhost:3001/*"],
    },
  },
});
