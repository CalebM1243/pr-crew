---
name: scope
description: Turn an idea, bug or finding into a GitHub issue a builder can finish without asking anything. Use before handing work to a builder.
argument-hint: "[idea, bug or issue number]"
---

Write one issue that a builder with no other context can finish.

1. Search open and closed issues first. Add to an existing one instead of filing a second. If it was tried and closed, it needs new evidence to come back.
2. Read the code it touches. Name the files and functions, and what must stay the same.
3. Fill in:
   - **Why:** what is wrong or missing, with evidence: a failing case, a measured number, a person's request. Without evidence, label it `status: idea`, and nobody builds it.
   - **Done when:** a checklist where each line is a test or a number. For "better" or "faster", write down the measure and the bar now, before there is a result to look at.
   - **Leave alone:** what is near it and out of scope.
   - **Waits on:** other issues, by number.
4. Size it. More than about two days of work gets split.
5. Check what else is in progress. If two items edit the same files, make one wait on the other, or first file a small item that separates those files.

Keep secrets, private names and paths on someone's computer out of the issue.
