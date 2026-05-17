import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawn, execSync } from "node:child_process";

const projectRoot = resolve(process.cwd());
const devVarsPath = resolve(projectRoot, ".dev.vars");
const localWranglerEntrypoint = resolve(projectRoot, "node_modules", "wrangler", "bin", "wrangler.js");

const REQUIRED_KEYS = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];
const WORKER_PORT = 8787;

function parseDevVars(filePath) {
  const result = {};
  if (!existsSync(filePath)) {
    return result;
  }

  const raw = readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    result[key] = value;
  }
  return result;
}

const vars = parseDevVars(devVarsPath);
const missing = REQUIRED_KEYS.filter((key) => !vars[key]);
if (missing.length > 0) {
  console.error(`[worker dev] Missing required .dev.vars keys: ${missing.join(", ")}`);
  process.exit(1);
}

function cleanupWindowsListeners(port) {
  if (process.platform !== "win32") {
    return;
  }

  try {
    const output = execSync(`netstat -ano | findstr LISTENING | findstr :${port}`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const pids = new Set();
    for (const line of output.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/\s+/);
      const pid = parts.at(-1);
      if (pid && /^\d+$/.test(pid)) {
        pids.add(pid);
      }
    }

    for (const pid of pids) {
      try {
        execSync(`taskkill /PID ${pid} /F`, { stdio: "ignore" });
      } catch {
        // Best effort cleanup only.
      }
    }
  } catch {
    // No active listeners found or netstat unavailable.
  }
}

cleanupWindowsListeners(WORKER_PORT);

const args = ["dev", "--port", String(WORKER_PORT)];
for (const [key, value] of Object.entries(vars)) {
  if (!value) continue;
  args.push("--var", `${key}:${value}`);
}

if (!existsSync(localWranglerEntrypoint)) {
  console.error("[worker dev] Could not find local Wrangler entrypoint. Run `npm install` in cloudflare-worker.");
  process.exit(1);
}

const child = spawn(process.execPath, [localWranglerEntrypoint, ...args], {
  stdio: "inherit",
  cwd: projectRoot,
  shell: false,
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
