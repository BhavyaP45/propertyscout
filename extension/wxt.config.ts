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
    ],
    externally_connectable: {
      matches: ["http://localhost:3000/*", "http://localhost:3001/*"],
    },
  },
});
