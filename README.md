# PR Crew

A Claude Code plugin for running several agents on one repository when you can't read every line they write.

> First draft, version 0.1.0. The merge check and the guard have tests. The full loop, with builders and reviewers working through real issues, has not been run with this plugin yet.

- **Scoped issues.** Work starts from a GitHub issue with evidence and a way to tell it is done.
- **Builders** each take one issue, on their own branch.
- **An independent reviewer** tries to break each pull request, and signs off one exact commit.
- **A merge check that is a script.** It reads GitHub and says no when the current commit wasn't reviewed, a thread is open, a required check was skipped, or the base branch is failing. A hook blocks `gh pr merge` and direct pushes to the base branch.

The rules come from things that went wrong: see [docs/LESSONS.md](docs/LESSONS.md).

## Is it for you?

Yes, if you run three or more agents on one repository and merges have become the slow or scary part. For one agent at a time, Claude Code's own `/code-review` and branch protection are enough.

## Try it

You need Node 20 or newer, and the GitHub CLI, signed in.

```
claude --plugin-dir ./pr-crew
```

Then, in your repository:

| Step | Command |
| --- | --- |
| Set the repository up, once | `/pr-crew:setup` |
| Turn an idea into an issue | `/pr-crew:scope <idea>` |
| Work through the ready issues | `/pr-crew:coordinate` |
| Check or merge pull requests | `/pr-crew:merge <numbers>` |

The kit does nothing in a repository without a `.pr-crew.json`.

## Settings

`.pr-crew.json`, in the root of the repository:

| Key | Default | Meaning |
| --- | --- | --- |
| `baseBranch` | `"main"` | The protected branch |
| `merge` | `"ask"` | `"ask"`: a person merges. `"auto"`: the check merges what passes |
| `mergeMethod` | `"merge"` | Or `"squash"`, `"rebase"` |
| `requiredChecks` | `[]` | Checks that must have run and passed. A skipped one counts as failed |
| `checksAfterReady` | `false` | Ignore results from before the pull request was marked ready |

## What it doesn't do

- **It isn't a security boundary.** An agent that sets out to get around the guard can. Turn on branch protection as well.
- **The sign-off is a comment.** GitHub won't let an account approve its own pull request, and agents usually share yours, so the reviewer writes a line naming the commit. The check accepts it only from people with write access, but it can't prove that a different agent wrote it.
- **It uses a lot.** Every change is read twice, by two agents.

## Tests

```
node --test tests/*.test.mjs
```

MIT licensed.
