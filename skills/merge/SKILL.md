---
name: merge
description: Check whether reviewed pull requests may merge, and merge them when the repository allows it. Use when a pull request has been reviewed or when asked to merge.
argument-hint: "[pull request numbers]"
---

Merging goes through a script that reads the facts from GitHub. Don't judge readiness yourself, and don't look for another way to merge when it says no.

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs" check <number>
node "${CLAUDE_PLUGIN_ROOT}/scripts/gate.mjs" merge <number>
```

It refuses unless the exact current commit was reviewed, every thread is resolved, every required check really ran and passed, there is no conflict, and the base branch isn't failing. With `"merge": "ask"` it reports, and a person merges.

**One pull request:** mark it ready for review, wait for the new CI run to finish, then `merge`.

**Several:**

1. `check` each one.
2. Merge them all together in a scratch worktree on top of the latest base branch, and run the tests there. Two pull requests can each pass and still fail together.
3. Leave out any that conflicts or fails, and tell its builder why.
4. `merge` the rest one after another.
5. Watch the base branch's own run. If it fails, nothing else goes in but the fix, which uses `--fixes-base`.

A failed check gets one re-run, and only if you can name the reason it failed by chance. File that reason as an issue.

Don't edit `.pr-crew.json` to get past a refusal. If a rule is wrong for this repository, tell the owner.
