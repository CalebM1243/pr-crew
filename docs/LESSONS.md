# What went wrong, and the rule it left behind

These come from one project: a single owner who didn't read the code, up to about 30 agents at a time, and 606 pull requests merged in two weeks. There was no comparison project without these rules, so this shows what happened, not how much each rule helped.

## Merging

**A green pull request that hadn't been tested.** To save CI time, draft pull requests skipped the slow tests, and the skipped jobs showed as passed. After "ready for review" was pressed, those old results stayed green on the same commit until the new run appeared. *Rule: required checks must have really run, after the pull request was marked ready.* The merge check enforces it with `checksAfterReady`.

**Merges that stopped every deploy.** Each merge cancelled the base branch's CI run for the merge before it. Deploys waited for a finished run, so for an hour and a half nothing went live, and nothing looked broken. After that was fixed, merges came faster than CI could finish and the same thing happened again another way. *Rule: never cancel the base branch's runs, and deploy the newest commit that passed, not only the newest commit.*

**Two good changes, one broken base branch.** Pull requests that each passed alone failed together: one changed a limit that the other's test relied on. *Rule: test ready pull requests together before merging them.*

**Merging one at a time.** Over half a day, 36 of 42 merge moments took a single pull request, and at 20 of them others were ready and left waiting. Meanwhile each merge put the waiting ones out of date. *Rule: whoever merges takes everything that is ready.*

## Reviewing

**Findings put off until later.** Small defects were at first marked optional and left for later. *Rule: found in this pull request, fixed in this pull request.* Reviewers left at least one finding they rated medium on 110 of the pull requests.

**Tests that couldn't fail.** Reviewers regularly found tests that still passed with the change taken out. *Rule: the reviewer breaks the code and checks that a test notices.*

**A good result that wasn't.** One feature was first measured as clearly better than what people did by hand. A review found a flaw in the measurement and the lead became a tie; a second review found another, and it became a loss. All in one night. *Rule: the reviewer works out the number again, and the bar is set before the result is known.*

**A pass mark that useless changes passed.** "Must improve in both test periods" sounds strict. Tried on changes known to do nothing, it let about one in four through. *Rule: try your pass mark on a change that does nothing first.*

## Running many agents

**More builders, same finish line.** Going to 30 agents at once moved the wait to CI, then to reviewers, then to merge conflicts. *Rule: add builders only while finished work isn't piling up.*

**Everyone in the same file.** About ten features each added a tab to one page, and each merge broke the others. After a small change that gave every tab its own file, a new tab cost one line in the shared one. *Rule: separate the files first, then split the work.*

**An agent that ran away.** One agent used 577 million tokens on a small fix. *Rule: look at what each agent has used, and stop the one that is out of proportion.*

**Agents that quietly stopped.** At several night-time checks no agent was working: each had finished a step and was waiting for someone. *Rule: a finished step has to lead to a next one, and someone has to own that.*

**Notes that grew too big to load.** The shared notes began as one file, and it outgrew what a session reads at the start. *Rule: one short file per subject, and an index with one line for each.*

**An owner with thirty conversations.** Questions and permission requests were spread over every agent. *Rule: one place to ask, one question at a time, each with a recommendation.*
