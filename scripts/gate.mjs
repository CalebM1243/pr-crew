// The merge check. `check <pr>` reports; `merge <pr>` also merges when the config allows it.
// Every fact is read from GitHub at the moment of asking. Anything unknown counts as "no".
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { loadConfig, FILE } from "./config.mjs";

const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const MARK = /^pr-crew: (reviewed|changes-needed) ([0-9a-f]{40}(?:[0-9a-f]{24})?)\s*$/gm;
const PASSED = ["success", "neutral", "skipped"];

// The newest verdict for this exact commit, from someone with write access to the repository.
export function verdict(notes, sha) {
  let latest = null;
  for (const note of notes) {
    if (!TRUSTED.includes(note.author_association)) continue;
    for (const [, word, marked] of (note.body ?? "").matchAll(MARK)) {
      const at = note.submitted_at ?? note.created_at ?? "";
      if (marked === sha && (!latest || at >= latest.at)) latest = { word, at };
    }
  }
  return latest?.word ?? null;
}

// Newest first. One commit can carry several runs of a check, for example when marking a pull
// request ready cancels its draft run. A cancelled run that was run again no longer matters.
// A failed one still does: two workflows may use the same check name.
export function current(checks) {
  const newest = [...checks].sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""));
  return newest.filter((c, i) => c.conclusion !== "cancelled" || !newest.slice(0, i).some((d) => d.name === c.name));
}

export function problems(facts, config, { fixesBase = false } = {}) {
  const { pr, notes, openThreads, baseChecks, readyAt } = facts;
  const checks = current(facts.checks);
  const found = [];
  if (pr.state !== "open") return [`The pull request is ${pr.merged ? "already merged" : pr.state}.`];
  if (pr.draft) found.push("It is still a draft.");
  if (pr.base.ref !== config.baseBranch) found.push(`It targets ${pr.base.ref}, not ${config.baseBranch}.`);
  if (pr.mergeable === false) found.push("It conflicts with the base branch.");
  if (pr.mergeable == null) found.push("GitHub hasn't worked out yet whether it conflicts. Try again in a few seconds.");

  const word = verdict(notes, pr.head.sha);
  if (word === "changes-needed") found.push("The reviewer asked for changes on this commit.");
  if (word === null) found.push(`No review covers the current commit (${pr.head.sha.slice(0, 8)}). A push after the review needs a new look.`);
  if (openThreads > 0) found.push(`${openThreads} review thread(s) are unresolved.`);

  if (!checks.length) found.push("No checks have run on this commit.");
  for (const check of checks) {
    if (check.status !== "completed") found.push(`Check "${check.name}" hasn't finished.`);
    else if (!PASSED.includes(check.conclusion)) found.push(`Check "${check.name}" ended as ${check.conclusion}.`);
  }
  for (const name of config.requiredChecks) {
    const check = checks.find((c) => c.name === name);
    if (!check) found.push(`Required check "${name}" never ran.`);
    else if (check.conclusion === "skipped") found.push(`Required check "${name}" was skipped, which GitHub shows as a pass.`);
    else if (config.checksAfterReady && readyAt && check.started_at < readyAt) {
      found.push(`Required check "${name}" ran while this was a draft. Wait for the run that started after it was marked ready.`);
    }
  }
  const red = current(baseChecks).filter((c) => c.status === "completed" && !PASSED.includes(c.conclusion));
  if (red.length && !fixesBase) {
    found.push(`${config.baseBranch} is failing (${red.map((c) => c.name).join(", ")}). Only its fix may merge: pass --fixes-base for that one.`);
  }
  return found;
}

const gh = (...args) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024 }));

function pages(path, pick = (body) => body) {
  const all = [];
  for (let page = 1; page <= 50; page++) {
    const items = pick(gh(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`));
    all.push(...items);
    if (items.length < 100) return all;
  }
  throw new Error(`${path} has more than 5,000 entries`);
}

function checksOn(repo, ref) {
  const runs = pages(`repos/${repo}/commits/${ref}/check-runs?filter=latest`, (b) => b.check_runs);
  const statuses = gh(`repos/${repo}/commits/${ref}/status?per_page=100`).statuses.map((s) => ({
    name: s.context,
    status: s.state === "pending" ? "in_progress" : "completed",
    conclusion: s.state,
    started_at: s.created_at,
  }));
  return [...runs, ...statuses];
}

function openThreads(repo, number) {
  const [owner, name] = repo.split("/");
  const query = `query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){
    pullRequest(number:$number){reviewThreads(first:100,after:$after){nodes{isResolved} pageInfo{hasNextPage endCursor}}}}}`;
  let open = 0;
  for (let after = null; ;) {
    const args = ["graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${number}`];
    if (after) args.push("-f", `after=${after}`);
    const { nodes, pageInfo } = gh(...args).data.repository.pullRequest.reviewThreads;
    open += nodes.filter((n) => !n.isResolved).length;
    if (!pageInfo.hasNextPage) return open;
    after = pageInfo.endCursor;
  }
}

function gather(repo, number, config) {
  const pr = gh(`repos/${repo}/pulls/${number}`);
  const events = config.checksAfterReady ? pages(`repos/${repo}/issues/${number}/events`) : [];
  return {
    pr,
    notes: [...pages(`repos/${repo}/pulls/${number}/reviews`), ...pages(`repos/${repo}/issues/${number}/comments`)],
    openThreads: openThreads(repo, number),
    checks: checksOn(repo, pr.head.sha),
    baseChecks: checksOn(repo, encodeURIComponent(config.baseBranch)),
    readyAt: events.filter((e) => e.event === "ready_for_review").map((e) => e.created_at).sort().pop() ?? null,
  };
}

function main() {
  const [action, number, ...flags] = process.argv.slice(2);
  if (!["check", "merge"].includes(action) || !/^\d+$/.test(number ?? "")) {
    console.error("Usage: gate.mjs check|merge <pull request number> [--fixes-base]");
    return 1;
  }
  const config = loadConfig(process.cwd());
  if (!config) { console.error(`No ${FILE} here. Run the pr-crew:setup skill first.`); return 1; }
  const repo = gh("repos/{owner}/{repo}").full_name;
  const facts = gather(repo, number, config);
  const found = problems(facts, config, { fixesBase: flags.includes("--fixes-base") });
  if (found.length) { console.log(`#${number} is not ready:\n${found.map((f) => `- ${f}`).join("\n")}`); return 2; }
  const sha = facts.pr.head.sha;
  if (action === "check" || config.merge === "ask") {
    console.log(`#${number} is ready at ${sha}.${action === "merge" ? ` "merge" is "ask" in ${FILE}, so a person merges it: ${facts.pr.html_url}` : ""}`);
    return 0;
  }
  // Pinning the commit makes GitHub refuse if someone pushed since the facts were read.
  gh("-X", "PUT", `repos/${repo}/pulls/${number}/merge`, "-f", `sha=${sha}`, "-f", `merge_method=${config.mergeMethod}`);
  console.log(`Merged #${number} at ${sha}.`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = main(); } catch (error) {
    console.error(`Could not check the pull request, so nothing was merged: ${error.stderr || error.message}`);
    process.exitCode = 1;
  }
}
