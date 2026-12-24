import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULTS } from "../scripts/config.mjs";
import { problem } from "../scripts/guard.mjs";

const on = (branch) => (command) => problem(command, DEFAULTS, () => branch);

for (const command of [
  "gh pr merge 12 --squash",
  "gh -R o/r pr merge 12",
  "cd x && gh pr merge 12",
  "GH_TOKEN=x gh pr merge 12",
  "bash -c 'gh pr merge 12'",
  "echo $(gh pr merge 12)",
  "gh api -X PUT repos/o/r/pulls/12/merge -f sha=abc",
  "gh api graphql -f 'query=mutation{mergePullRequest(input:{})}'",
  "git push origin main",
  "git push origin HEAD:main",
  "git push origin HEAD:refs/heads/main",
  "git -C repo push origin main",
  "git push --all origin",
  "git push -f origin feature",
  "git push -uf origin feature",
  "git push --force origin feature",
  "git push origin +feature",
]) test(`blocks: ${command}`, () => assert.ok(on("feature")(command)));

for (const command of [
  "git push -u origin feature",
  "git push",
  "git push origin HEAD",
  "git push --force-with-lease origin feature",
  "git push origin main-menu",
  "git stash push -m main",
  "git commit -m 'explain gh pr merge; git push origin main'",
  "cat > notes.md <<'EOF'\ngh pr merge 12\nEOF",
  "gh pr view 12",
  "gh pr create --title 'merge main'",
  "grep -r 'gh pr merge' docs",
  "node /kit/scripts/gate.mjs merge 12",
]) test(`allows: ${command}`, () => assert.equal(on("feature")(command), null));

test("a bare push is blocked while on the base branch", () => {
  assert.ok(on("main")("git push"));
  assert.ok(on("main")("git push origin HEAD"));
});

const run = (cwd, input) => spawnSync("node", [fileURLToPath(new URL("../scripts/guard.mjs", import.meta.url))], { input: JSON.stringify({ cwd, ...input }), encoding: "utf8" });
const merge = { tool_name: "Bash", tool_input: { command: "gh pr merge 1" } };

test("the hook stays out of repositories without a config", () => {
  const result = run(mkdtempSync(join(tmpdir(), "crew-")), merge);
  assert.deepEqual([result.status, result.stdout], [0, ""]);
});

test("the hook denies in a repository with one, for shell and MCP merges", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-"));
  writeFileSync(join(dir, ".pr-crew.json"), "{}");
  for (const input of [merge, { tool_name: "mcp__github__merge_pull_request", tool_input: {} }]) {
    assert.equal(JSON.parse(run(dir, input).stdout).hookSpecificOutput.permissionDecision, "deny");
  }
});

test("a broken config blocks instead of switching the guard off", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-"));
  writeFileSync(join(dir, ".pr-crew.json"), "{");
  assert.equal(run(dir, merge).status, 2);
});
