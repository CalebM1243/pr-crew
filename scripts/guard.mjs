// PreToolUse hook: stops merges that skip the check, and pushes that skip review.
// It catches mistakes. It is not a security boundary: use branch protection for that.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.mjs";

const USE_GATE = "Merges go through the merge check. Use the pr-crew:merge skill.";

// Splits a shell command into simple commands, each a list of words. Quotes are respected,
// so a commit message that mentions "gh pr merge" is one word, not a command.
export function simpleCommands(text) {
  const source = text.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "$3");
  const commands = [];
  let words = [];
  let word = null;
  let quote = null;
  const endWord = () => { if (word !== null) words.push(word); word = null; };
  const endCommand = () => { endWord(); if (words.length) commands.push(words); words = []; };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === "\\" && quote === '"' && i + 1 < source.length) word += source[++i];
      else word += c;
    } else if (c === "'" || c === '"') { quote = c; word ??= ""; }
    else if (c === "\\" && i + 1 < source.length) { const next = source[++i]; if (next !== "\n") word = (word ?? "") + next; }
    else if (";|&()\n`".includes(c)) endCommand();
    else if (/\s/.test(c)) endWord();
    else word = (word ?? "") + c;
  }
  endCommand();
  return commands;
}

function currentBranch(cwd) {
  try {
    return execFileSync("git", ["branch", "--show-current"], { cwd, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch { return ""; }
}

function pushProblem(args, base, branch) {
  const refs = args.filter((a) => !a.startsWith("-")).slice(1);
  const targets = refs.length ? refs.map((r) => r.replace(/^\+/, "").split(":").pop()) : [branch()];
  const resolved = targets.map((t) => (t === "HEAD" ? branch() : t).replace(/^refs\/heads\//, ""));
  if (args.includes("--all") || args.includes("--mirror") || resolved.includes(base)) {
    return `Don't push to ${base} directly. Push a branch and open a pull request.`;
  }
  if (args.includes("--force") || args.some((a) => /^-[a-zA-Z]*f/.test(a)) || refs.some((r) => r.startsWith("+"))) {
    return "Don't force-push: it can drop another agent's commits. Merge instead, or use --force-with-lease on your own branch.";
  }
  return null;
}

export function problem(command, config, branch) {
  for (let words of simpleCommands(command)) {
    while (words.length && (/^\w+=/.test(words[0]) || ["sudo", "env", "command", "time", "exec"].includes(words[0]))) words = words.slice(1);
    const [program, ...args] = words;
    if (["bash", "sh", "zsh"].includes(program)) {
      const at = args.findIndex((a) => /^-\w*c$/.test(a));
      const inner = at >= 0 && args[at + 1] ? problem(args[at + 1], config, branch) : null;
      if (inner) return inner;
    }
    if (program === "gh") {
      const verbs = args.filter((a) => !a.startsWith("-"));
      if (args.includes("pr") && args[args.indexOf("pr") + 1] === "merge") return USE_GATE;
      if (verbs[0] === "api" && args.some((a) => /\/pulls\/[^/]+\/merge$/.test(a) || /mergePullRequest|enablePullRequestAutoMerge/.test(a))) return USE_GATE;
    }
    if (program === "git") {
      const at = args.indexOf("push");
      const found = at >= 0 && !args.slice(0, at).some((a) => ["stash", "subtree"].includes(a))
        ? pushProblem(args.slice(at + 1), config.baseBranch, branch) : null;
      if (found) return found;
    }
  }
  return null;
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const config = loadConfig(input.cwd);
  if (!config) return;
  const reason = input.tool_name === "Bash"
    ? problem(input.tool_input.command ?? "", config, () => currentBranch(input.cwd))
    : USE_GATE;
  if (!reason) return;
  console.log(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `pr-crew: ${reason}` },
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(`pr-crew guard: ${error.message}`); process.exit(2); });
}
