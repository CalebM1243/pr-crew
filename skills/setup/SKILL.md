---
name: setup
description: Set up PR Crew in a repository - the config file, labels, issue form and project rules. Use once per repository, or when its CI checks change.
disable-model-invocation: true
---

Set up this repository for the crew. Show the person what you will add before you add it, and put it in a pull request.

1. Check that `node --version` is 20 or newer and that `gh api user` works. Without Node the guard can't run, and Claude Code goes on without it, so stop here if it is missing.
2. Look at the CI workflows and at the checks on two or three recent pull requests. Work out:
   - which checks must pass, by their exact names;
   - whether CI does less on draft pull requests;
   - whether a new push to the base branch cancels the run before it. If deploys wait for that run, point this out: a series of merges will then stop anything from being deployed.
3. Write `.pr-crew.json`:

   ```json
   {
     "baseBranch": "main",
     "merge": "ask",
     "mergeMethod": "merge",
     "requiredChecks": ["tests"],
     "checksAfterReady": false
   }
   ```

   Start with `"merge": "ask"`. Only the person may change it to `"auto"`.
4. Copy `${CLAUDE_PLUGIN_ROOT}/templates/crew-item.yml` to `.github/ISSUE_TEMPLATE/`, and create the labels listed in `${CLAUDE_PLUGIN_ROOT}/templates/labels.txt` that don't exist yet.
5. Add the text of `${CLAUDE_PLUGIN_ROOT}/templates/project-rules.md` to the repository's `CLAUDE.md`. Fill in its blanks with the person's answers.
6. Tell the person to turn on branch protection for the base branch (a pull request required, the same checks required). The guard in this kit catches mistakes; branch protection is what enforces the rule.
