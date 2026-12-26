import { defineConfig } from "spacefast/config";

export default defineConfig({
  "name": "Workout Tracker",
  "runtime": {
    "kind": "zero",
    "server": "server/index.ts",
    "client": "client/index.tsx"
  }
});
