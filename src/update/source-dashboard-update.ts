import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { proxyIdentityAt } from "../server/proxy-liveness";
import { restartServiceManagerAfterUpdate } from "./job-supervised-restart";
import type { UpdateCheckResult } from "./job";
import type { UpdateMutationAuthorizer } from "./mutation-guard.mjs";
import { runUpdateRestartWithOwnershipLease } from "./restart-ownership";
import { createUpdateServiceHomePolicy, inspectUpdateServiceHome } from "./service-home-authority";
import { readServiceManagerPid } from "./supervised-recovery.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const upstream = "https://github.com/lidge-jun/opencodex.git";
const optIn = "opencodex.dashboardUpdate";
const assets = ["node_modules", "gui/node_modules", "gui/dist", "src/generated/compatibility-version.json"];
const env = {
  HOME: homedir(),
  PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  CI: "1",
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync("/usr/bin/git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 90_000,
  }).trim();
}

export function sourceDashboardUpdatesEnabled(): boolean {
  try {
    return process.platform === "darwin" && lstatSync(join(root, ".git")).isDirectory()
      && git(root, "config", "--local", "--bool", "--get", optIn) === "true";
  } catch { return false; }
}

/** Prepare everything outside the live checkout. Keep the previous artifacts until publication completes. */
export function installSourceDashboardRelease(
  checkout: string, version: string, runningVersion: string, authorize: UpdateMutationAuthorizer,
  report: (message: string) => void,
): string | null {
  if (!/^\d+\.\d+\.\d+(?:-preview\.\d+(?:\.\d+)?)?$/.test(version)) return "Invalid source release version.";
  const manifestPath = join(checkout, "package.json");
  const head = () => git(checkout, "rev-parse", "HEAD");
  const clean = () => !git(checkout, "status", "--porcelain", "--untracked-files=normal");
  const original = head();
  const branch = git(checkout, "symbolic-ref", "HEAD");
  if (!clean()) return "Commit or stash local changes before updating the source checkout.";
  if (JSON.parse(readFileSync(manifestPath, "utf8")).version !== runningVersion) {
    return "The source checkout changed since the proxy started. Restart it before updating.";
  }

  const scratch = mkdtempSync(join(dirname(checkout), ".opencodex-update-"));
  const staging = join(scratch, "release");
  let retainScratch = false;
  let failure = "Could not fetch or merge the upstream release. Resolve the merge in the source checkout.";
  try {
    report("Merging the upstream release in a temporary checkout.");
    git(scratch, "clone", "--shared", "--no-tags", "--no-checkout", "--", checkout, staging);
    git(staging, "checkout", "--detach", original);
    git(staging, "fetch", "--no-tags", upstream, `refs/tags/v${version}`);
    git(staging, "merge", "--no-commit", "--no-ff", "FETCH_HEAD");
    const manifest = join(staging, "package.json");
    const contents = readFileSync(manifest, "utf8");
    const versioned = contents.replace(/^  "version": "[^"]+",$/m, `  "version": "${version}",`);
    if (JSON.parse(versioned).version !== version) return "The upstream release manifest is invalid.";
    writeFileSync(manifest, versioned);
    git(staging, "add", "--", "package.json");
    git(staging, "-c", "user.name=OpenCodex Updater", "-c", "user.email=opencodex-updater@localhost",
      "commit", "--no-gpg-sign", "-m", `chore(release): merge upstream v${version}`);

    report("Installing dependencies and building the updated dashboard.");
    const build = (bin: string, args: string[]) => execFileSync(bin, args, {
      cwd: staging, env, timeout: 360_000, stdio: "ignore",
    });
    failure = "Could not install the source release dependencies. The current installation is still running.";
    build(process.execPath, ["install", "--frozen-lockfile"]);
    const bun = join(staging, "node_modules", ".bin", "bun");
    failure = "Could not build the updated dashboard. The current installation is still running.";
    build(bun, ["run", "build:gui"]);
    failure = "The staged source release could not start. The current installation is still running.";
    build(bun, ["src/cli/index.ts", "--version"]);
    failure = "The staged source release did not produce the expected artifacts.";
    for (const path of assets) {
      if (!existsSync(join(staging, path)) || !git(staging, "check-ignore", "--", path)
        || (existsSync(join(checkout, path)) && !git(checkout, "check-ignore", "--", path))) return failure;
    }

    failure = "Could not publish the source release. The previous installation was restored.";
    const candidate = git(staging, "rev-parse", "HEAD");
    git(checkout, "fetch", "--no-tags", "--no-write-fetch-head", "--", staging, candidate);
    if (git(checkout, "symbolic-ref", "HEAD") !== branch || head() !== original || !clean() || !authorize("package")) {
      return "The source checkout or service ownership changed during the update. Retry after reviewing local changes.";
    }
    const moves: Array<[string, string]> = [];
    const move = (from: string, to: string) => {
      renameSync(from, to);
      moves.push([to, from]);
    };
    try {
      for (const [index, path] of assets.entries()) {
        const live = join(checkout, path);
        if (existsSync(live)) move(live, join(scratch, `previous-${index}`));
        move(join(staging, path), live);
      }
      git(checkout, "merge", "--ff-only", candidate);
    } catch {
      try {
        for (const [from, to] of moves.reverse()) renameSync(from, to);
      } catch {
        retainScratch = true;
        return "Source update rollback did not complete. The previous artifacts are in the temporary update directory.";
      }
      return failure;
    }
    return null;
  } catch {
    return failure;
  } finally {
    if (!retainScratch) rmSync(scratch, { recursive: true, force: true });
  }
}

export async function runSourceDashboardUpdate(check: UpdateCheckResult,
  target: { port: number; hostname: string; oldPid?: number }, restart: boolean,
  report: (message: string, status?: "restarting") => void,
): Promise<{ ok: true; message: string; authorize: UpdateMutationAuthorizer } | { ok: false; message: string }> {
  const fail = (message: string) => ({ ok: false as const, message });
  const policy = createUpdateServiceHomePolicy(inspectUpdateServiceHome, report);
  const authorize = policy.authorizeMutation;
  if (!sourceDashboardUpdatesEnabled() || !check.latestVersion || policy.initial.kind !== "same"
    || !target.oldPid || readServiceManagerPid() !== target.oldPid || !authorize("package")) {
    return fail("Source update requires an opted-in checkout running under its own launchd service.");
  }
  const error = installSourceDashboardRelease(root, check.latestVersion, check.currentVersion, authorize, report);
  if (error) return fail(error);
  if (restart) {
    report("Source release installed. Restarting the proxy.", "restarting");
    const result = await runUpdateRestartWithOwnershipLease(undefined, lease =>
      restartServiceManagerAfterUpdate({ ...target, release: lease.releaseForServiceManager, authorizeMutation: authorize }, report));
    const proxy = result.kind === "veto" || result.value !== "supervised" ? null : await proxyIdentityAt(target.port, target);
    if (!proxy || proxy.version !== check.latestVersion || proxy.pid === target.oldPid) {
      return fail("The source release was installed, but the updated proxy could not be verified. Check the background service status.");
    }
  }
  if (!authorize("publish")) return fail("The service ownership changed during the source update.");
  return { ok: true, authorize, message: restart ? "The updated proxy is healthy." : "Source release installed. Restart the proxy to use the new version." };
}
