// Finds and reads .pr-crew.json. The kit does nothing in a repository without one.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const FILE = ".pr-crew.json";

export const DEFAULTS = {
  baseBranch: "main",
  // "ask": the check reports, a person merges. "auto": the check may merge.
  merge: "ask",
  mergeMethod: "merge",
  // Checks that must have run and passed. A skipped required check is a failure.
  requiredChecks: [],
  // Set true if your CI does less work on draft PRs: old draft results then don't count.
  checksAfterReady: false,
};

export function findConfig(start) {
  for (let dir = start; ; dir = dirname(dir)) {
    const path = join(dir, FILE);
    if (existsSync(path)) return path;
    if (dirname(dir) === dir) return null;
  }
}

export function loadConfig(start) {
  const path = findConfig(start);
  if (!path) return null;
  const config = { ...DEFAULTS, ...JSON.parse(readFileSync(path, "utf8")) };
  if (!["ask", "auto"].includes(config.merge)) throw new Error(`${FILE}: "merge" must be "ask" or "auto"`);
  if (!["merge", "squash", "rebase"].includes(config.mergeMethod)) {
    throw new Error(`${FILE}: "mergeMethod" must be "merge", "squash" or "rebase"`);
  }
  if (!Array.isArray(config.requiredChecks)) throw new Error(`${FILE}: "requiredChecks" must be a list`);
  return config;
}

// Was this module started as a command, not imported? Links are resolved on both sides: Node
// resolves them in import.meta.url but not in argv, and a plugin folder can be a link.
export function isCommand(moduleUrl) {
  if (!process.argv[1] || !existsSync(process.argv[1])) return false;
  return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(moduleUrl));
}
