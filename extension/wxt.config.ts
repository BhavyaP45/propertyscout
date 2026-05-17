import { defineConfig } from "wxt";

export default defineConfig({
  extensionApi: "chrome",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Property Scout",
    description: "Personalised property scores on realtor.ca",
    permissions: ["storage"],
    host_permissions: [
      "*://*.realtor.ca/*",
      "https://nominatim.openstreetmap.org/*",
      "https://photon.komoot.io/*",
      "https://overpass-api.de/*",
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
