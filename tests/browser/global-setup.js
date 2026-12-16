import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const viteEntry = path.join(projectRoot, "node_modules", "vite", "bin", "vite.js");
const baseUrl = "http://127.0.0.1:4173/";

async function isServerAvailable() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1000);
  try {
    const response = await fetch(baseUrl, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return Promise.race([
    new Promise((resolve) => child.once("exit", () => resolve(true))),
    delay(timeoutMs).then(() => false),
  ]);
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (!child.kill("SIGTERM") && child.exitCode === null) {
    throw new Error("Could not send a termination signal to the Playwright Vite server process.");
  }
  if (await waitForExit(child, 5000)) return;

  child.kill("SIGKILL");
  if (!(await waitForExit(child, 5000))) {
    throw new Error("The Playwright Vite server process did not exit after termination.");
  }
}

export default async function globalSetup() {
  // Leave a server owned by another process alone when Playwright is configured
  // to reuse the standard local test URL.
  if (await isServerAvailable()) return;

  const child = spawn(process.execPath, [viteEntry, "--host", "127.0.0.1", "--port", "4173", "--strictPort"], {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
  });
  let launchError = null;
  child.once("error", (error) => { launchError = error; });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) {
      if (await isServerAvailable()) return;
      throw new Error(`Vite exited before the browser test server became ready (exit code ${child.exitCode}).`);
    }
    if (await isServerAvailable()) return () => stopServer(child);
    await delay(150);
  }

  await stopServer(child);
  throw new Error("Vite did not become available at http://127.0.0.1:4173/ within 30 seconds.");
}
