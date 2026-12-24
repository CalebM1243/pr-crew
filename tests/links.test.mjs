// The kit can be reached through a link to its folder. A script that then does nothing exits 0,
// which reads as "allowed" for the guard and "ready" for the merge check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "crew-"));
const kit = join(dir, "kit");
symlinkSync(fileURLToPath(new URL("..", import.meta.url)), kit, "junction");
writeFileSync(join(dir, ".pr-crew.json"), "{}");
const run = (script, args, input) => spawnSync(process.execPath, [...args, join(kit, "scripts", script)], { cwd: dir, input, encoding: "utf8" });

for (const args of [[], ["--preserve-symlinks-main"]]) {
  const how = ["through a linked folder", ...args].join(" with ");

  test(`the guard still denies ${how}`, () => {
    const result = run("guard.mjs", args, JSON.stringify({ cwd: dir, tool_name: "Bash", tool_input: { command: "gh pr merge 1" } }));
    assert.match(result.stdout, /"permissionDecision":"deny"/, result.stderr);
  });

  test(`the merge check still runs ${how}`, () => {
    const result = run("gate.mjs", args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage: gate\.mjs/);
  });
}
