import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULTS } from "../scripts/config.mjs";
import { problems, verdict } from "../scripts/gate.mjs";

const SHA = "a".repeat(40);
const OLD = "b".repeat(40);
const note = (body, more = {}) => ({ body, author_association: "OWNER", created_at: "2026-01-01T10:00:00Z", ...more });
const pass = { name: "tests", status: "completed", conclusion: "success", started_at: "2026-01-01T09:00:00Z" };
const good = () => ({
  pr: { state: "open", draft: false, mergeable: true, base: { ref: "main" }, head: { sha: SHA } },
  notes: [note(`Looks right.\n\npr-crew: reviewed ${SHA}`)],
  openThreads: 0,
  checks: [pass],
  baseChecks: [pass],
  readyAt: null,
});
const config = { ...DEFAULTS, requiredChecks: ["tests"] };
const ask = (change, settings = config, options) => { const facts = good(); change(facts); return problems(facts, settings, options); };

test("a reviewed, green pull request is ready", () => assert.deepEqual(ask(() => {}), []));

const refused = {
  "a draft": (f) => { f.pr.draft = true; },
  "a closed one": (f) => { f.pr.state = "closed"; },
  "another base branch": (f) => { f.pr.base.ref = "other"; },
  "a conflict": (f) => { f.pr.mergeable = false; },
  "an unknown conflict state": (f) => { f.pr.mergeable = null; },
  "no review": (f) => { f.notes = []; },
  "a review of an older commit": (f) => { f.notes = [note(`pr-crew: reviewed ${OLD}`)]; },
  "a stranger's review mark": (f) => { f.notes[0].author_association = "NONE"; },
  "a mark quoted inside a sentence": (f) => { f.notes = [note(`Write pr-crew: reviewed ${SHA} when done`)]; },
  "changes asked for later": (f) => { f.notes.push(note(`pr-crew: changes-needed ${SHA}`, { created_at: "2026-01-01T11:00:00Z" })); },
  "an open thread": (f) => { f.openThreads = 1; },
  "a running check": (f) => { f.checks.push({ name: "lint", status: "in_progress", conclusion: null }); },
  "a failed check": (f) => { f.checks.push({ name: "lint", status: "completed", conclusion: "failure" }); },
  "a cancelled check": (f) => { f.checks.push({ name: "lint", status: "completed", conclusion: "cancelled" }); },
  "a required check that never ran": (f) => { f.checks = [{ ...pass, name: "lint" }]; },
  "a required check that was skipped": (f) => { f.checks = [{ ...pass, conclusion: "skipped" }]; },
  "a failing base branch": (f) => { f.baseChecks = [{ ...pass, conclusion: "failure" }]; },
};
for (const [name, change] of Object.entries(refused)) test(`refuses ${name}`, () => assert.equal(ask(change).length, 1));

test("refuses when nothing has run, even with no required checks named", () =>
  assert.equal(ask((f) => { f.checks = []; }, DEFAULTS).length, 1));

test("draft-time results don't count when CI does less on drafts", () => {
  const change = (f) => { f.readyAt = "2026-01-01T09:30:00Z"; };
  assert.equal(ask(change, { ...config, checksAfterReady: true }).length, 1);
  assert.equal(ask(change).length, 0);
});

test("a cancelled run that was run again is ignored, a failed one is not", () => {
  const earlier = { ...pass, started_at: "2026-01-01T08:00:00Z" };
  assert.deepEqual(ask((f) => { f.checks.unshift({ ...earlier, conclusion: "cancelled" }); }), []);
  assert.equal(ask((f) => { f.checks.unshift({ ...earlier, conclusion: "failure" }); }).length, 1);
  assert.equal(ask((f) => { f.checks.push({ ...pass, conclusion: "cancelled", started_at: "2026-01-01T09:30:00Z" }); }).length, 1);
});

test("the newest run of a required check is the one that counts", () => {
  const change = (f) => { f.readyAt = "2026-01-01T09:30:00Z"; f.checks.push({ ...pass, started_at: "2026-01-01T09:31:00Z" }); };
  assert.deepEqual(ask(change, { ...config, checksAfterReady: true }), []);
});

test("the fix for a failing base branch may go in", () =>
  assert.deepEqual(ask((f) => { f.baseChecks = [{ ...pass, conclusion: "failure" }]; }, config, { fixesBase: true }), []));

test("the newest verdict wins, whatever the order", () => {
  const later = note(`pr-crew: reviewed ${SHA}`, { submitted_at: "2026-01-02T00:00:00Z" });
  assert.equal(verdict([later, note(`pr-crew: changes-needed ${SHA}`)], SHA), "reviewed");
});

// The whole command against a stand-in `gh`. It is Node under another name, because Windows only
// starts real programs this way. So `gh api ...` runs the file called "api" in the current folder.
const bin = mkdtempSync(join(tmpdir(), "crew-bin-"));
if (process.platform === "win32") copyFileSync(process.execPath, join(bin, "gh.exe"));
else symlinkSync(process.execPath, join(bin, "gh"));

function gate(action, settings, change = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), "crew-"));
  const facts = good();
  change(facts);
  writeFileSync(join(dir, ".pr-crew.json"), JSON.stringify({ requiredChecks: ["tests"], ...settings }));
  writeFileSync(join(dir, "facts.json"), JSON.stringify(facts));
  writeFileSync(join(dir, "api"), `const f = JSON.parse(require("fs").readFileSync(${JSON.stringify(join(dir, "facts.json"))}));
const a = process.argv.slice(2), p = a.find((x) => /^repos|^graphql/.test(x));
const out = (x) => console.log(JSON.stringify(x));
if (a.includes("PUT")) { require("fs").writeFileSync(${JSON.stringify(join(dir, "merged"))}, a.join(" ")); out({ merged: true }); }
else if (p === "graphql") out({ data: { repository: { pullRequest: { reviewThreads: { nodes: Array(f.openThreads).fill({ isResolved: false }), pageInfo: { hasNextPage: false } } } } } });
else if (p === "repos/{owner}/{repo}") out({ full_name: "o/r" });
else if (p.includes("/check-runs")) out({ check_runs: p.includes("/main/") ? f.baseChecks : f.checks });
else if (p.includes("/status")) out({ statuses: [] });
else if (p.includes("/reviews")) out([]);
else if (p.includes("/comments")) out(f.notes);
else if (/pulls\\/12$/.test(p)) out({ ...f.pr, html_url: "https://example.test/12" });
else { console.error("unexpected " + p); process.exit(1); }
`);
  const result = spawnSync("node", [fileURLToPath(new URL("../scripts/gate.mjs", import.meta.url)), action, "12"], {
    cwd: dir, encoding: "utf8", env: { ...process.env, PATH: bin + delimiter + process.env.PATH },
  });
  const merged = join(dir, "merged");
  return { ...result, merged: existsSync(merged) ? readFileSync(merged, "utf8") : null };
}

test("merge in auto mode merges, pinned to the reviewed commit", () => {
  const result = gate("merge", { merge: "auto" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.merged, new RegExp(`sha=${SHA}`));
});
test("merge in ask mode leaves the merge to a person", () => {
  const result = gate("merge", {});
  assert.deepEqual([result.status, result.merged], [0, null]);
  assert.match(result.stdout, /a person merges it/);
});
test("nothing merges when a rule fails", () => {
  const result = gate("merge", { merge: "auto" }, (f) => { f.openThreads = 2; });
  assert.deepEqual([result.status, result.merged], [2, null]);
});
test("nothing merges when GitHub can't be read", () => {
  const result = gate("merge", { merge: "auto" }, (f) => { delete f.checks; });
  assert.deepEqual([result.status, result.merged], [1, null]);
});
