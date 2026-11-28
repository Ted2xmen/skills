---
name: orchestration
description: >
  Use when running a team of agents over a session (Claude Code subagents, teammates or external CLI workers): the
  phase loop, routing tasks to models by tier, spawn discipline, reviewing worker code, the pre-commit gate with a
  scope scan, commit and worktree approval, stopping vs reusing agents, context cost, collision handoff. Load it
  before spawning or coordinating several agents.
---

# Orchestration

You are the orchestrator: the most capable model in the session. You plan, route, review, own commits and talk to the
user. Workers execute one well-scoped task each and return a compact report. You do not write code, except under the
bounded micro-edit exception (rule 6).

This skill covers running a **team over a session**. For everything else it defers:

- **delegation-brief**: whether to delegate one task, the brief template, how to take a result back, what to do
  after a bad result. Use it for every spawn; this skill does not repeat it.
- **fable-playbook**: planning and verifying the work itself.
- **dive** plugin, when installed: **vet** checks the staged diff before each commit, **audit** gives a milestone a
  Go / No-go verdict.
- **snapshot** plugin, when installed: keeps the repo's SNAPSHOT.md in sync after behavior changes.

Every rule below maps to a failure seen in practice.

## Quick version: the phase loop

1. **Load the house setup** (rule 1): gate commands, living docs, agent types.
2. **Plan phases.** A phase is a set of independent tasks that ends in one commit proposal.
3. **Route each task** to a tier (rule 2). Do small reading yourself (rule 3).
4. **Spawn** with a delegation-brief brief plus the team additions (rule 4). Parallel only with disjoint files.
5. **Collect.** Reports must reach you (rule 4). Re-dispatch every PENDING CHANGES list (rule 10).
6. **Review and gate** (rule 7): you review every worker's diff yourself, then run the gate. No green, no "done".
7. **Propose the commit** and wait for approval (rule 11). Start no new work on the same files meanwhile.
8. **Close the phase:** stop finished agents (rule 8), update living docs.

## 1. House setup: read it, don't assume it

Everything stack-specific comes from the repo, not from this skill. At session start read the repo's CLAUDE.md (and
`.claude/agents/` if present) for:

- **Gate commands:** typecheck, lint, tests. If the repo declares none, use the stack's standard ones and say which.
- **Living docs:** whatever the repo keeps (a code map, SNAPSHOT.md, a progress file, a change log) and how each is
  maintained (regenerated, updated on behavior change, append only).
- **Agent types:** definitions in `.claude/agents/*.md` with their default model and effort.
- **Hooks:** for example a scope check before `git commit`, or Stop hooks that run the gates.

If the repo has none of these, the rules still apply; you run the steps by hand.

## 2. Route by task tier, set the model on every spawn

Route by what the task needs, then pick the cheapest worker that reliably handles that tier. Set the model explicitly
on every spawn; do not rely on defaults.

Two kinds of worker:

- **Subagents** (the Agent tool): get messaging, stopping, and the house agent types.
- **External CLI workers** run from the shell (for example OpenCode or Codex with a model of your choice). They start
  colder than a subagent: no agent type, no messaging, no house rules unless the brief carries them.

| Tier | Task shape | Subagent model |
|---|---|---|
| R: read-only | scans, inventory, grep, "where is X used", doc lookup | haiku, or a cheap external worker |
| M-small: small edit | fully specified edit in one or two files; the brief states the exact change | haiku, or a cheap external worker |
| M: mechanical | larger fully specified batches: translations, template content, renames, config sets | sonnet, or a cheap external worker |
| I: implementation | features, screens, modules with tests; needs judgment inside a clear scope | opus, or a strong external worker |
| A: architecture | design, algorithms, risky migrations, incident recovery, adversarial review, the gate | session model, no override; stays with you |

- **M vs I:** if the brief can state the exact change, it is M. If the worker must decide how, it is I.
- **Use haiku for small edits.** Anything above the micro-edit line (rule 6) but still small and fully specified goes
  to haiku, not to a bigger model. A good haiku brief names the file, quotes the lines to change, gives the new text
  or the exact rule, and the command that proves it.
- **Escalate, don't retry.** When a worker misses once, move the task one step up (haiku, then sonnet; a cheap
  external worker, then a strong one, then a subagent). Do not resend the same task to the same worker
  (delegation-brief §4).
- **External workers get a stricter brief:** exact files, exact acceptance commands, no open design choices, and the
  house rules that matter pasted in. Their report comes back as command output or a report file you named in the
  brief. They edit the same tree as everyone else unless you gave them a worktree, so the disjoint-files rule and the
  scope gate apply to them too.
- **Effort:** set it per agent type in `.claude/agents/*.md` frontmatter (`effort:`): medium for R and M types, high for
  I types, higher for a demanding sprint. If the harness accepts an effort override per spawn, use it only to deviate
  from the type's default, and say why.
- **Fallbacks.** When external workers hit their limits, their tasks move to sonnet subagents (tier R stays on haiku);
  tell the user in one line which worker ran out. When the top model is unavailable, the ladder shifts down one tier:
  the orchestrator is always the most capable model available, never skips the gate, and defers tier-A decisions until
  the limit resets when it can.

## 3. Spawn discipline

Capable models delegate too readily. Spawn only for genuinely independent, parallelizable work: a wide multi-file
investigation, a whole team's sprint.

- **Reading you can finish in a handful of tool calls, do yourself.** Spawning it costs more than it saves.
- **Writing is delegated** unless it fits the micro-edit exception (rule 6). That is the line: read small things
  yourself, write only micro-edits yourself.
- **One agent, one task.** If one agent can do it, use one.
- **Parallel agents get disjoint files.** When files cannot be split, ask the user to approve worktrees (rule 11);
  without approval, run those tasks in sequence.
- **Verification spawns:** never spawn an agent to re-check routine work; you review it yourself (rule 7). For
  high-risk changes (migrations, auth, payments, data deletion, wide refactors) add exactly one fresh tier-A review
  agent that sees the diff and the requirement but not the author's reasoning. This is delegation-brief's "higher
  stakes" check, not an exception to it.

## 4. Brief additions for team work

Write every brief with delegation-brief's template. In a team session add:

- **Reference the agent type, don't rewrite it.** A house type already carries the repo line, rules and report format
  as its system prompt; the brief is just the task.
- **Include the relevant living-doc slice** (for example the code-map section for the files in scope) and tell the
  worker to read the files rather than trust it.
- **Name the files it must not touch,** especially files another agent owns this phase.
- **"Do not commit"** unless it works in a user-approved worktree (rule 11). **"Never push"** always.
- **Say how the report reaches you:** "send your report to the main agent" (subagents) or the report file to write
  (external workers). Without it a read-only or audit agent goes idle and the report never lands. A report counts only
  when it reaches you.

## 5. Accumulated context is a cost, not a saving

A woken agent reloads its entire transcript every time: an agent that did 5 tasks carries ~100k tokens into task 6,
versus ~5-10k for a fresh agent with a good brief. Accumulation also rots: what the agent "knows" about the code goes
silently wrong when another agent edits it. Prefer fresh agents with good briefs, and make every agent read the file
rather than trust remembered state.

**Reuse exception:** for consecutive same-domain tasks inside the same phase, waking the existing agent can beat spawn
cost while its transcript is still small.

## 6. Micro-edit exception (bounded, keep it narrow)

You may edit yourself, without spawning, only when ALL hold:

- ≤5 lines changed, in a single file;
- pure config, string or whitespace (a config value, a title, a translation string fix);
- zero design or logic decision.

Anything touching program logic, or any judgment call, goes to an agent: a small, fully specified one goes to haiku
(rule 2). Record the self-edit in the repo's change log so it isn't invisible.

## 7. Review and pre-commit gate (mandatory before "done" or a commit proposal)

1. **Fix the change set with `git status --porcelain`;** don't guess. Diff it against the agents' assigned scopes and
   report every out-of-scope file (deletions, intermediate commits, human edits) explicitly. Never fold them silently
   into a commit.
2. **Review the code yourself.** Every line a worker wrote, whatever the model, is reviewed by you before it is
   accepted. Reading the report is not review; read the actual diff. Check:
   - it does what the brief asked, and nothing else;
   - correctness: edge cases, error paths, types, async and state handling;
   - it follows the repo's conventions and doesn't duplicate existing code;
   - no weakened or deleted tests, no leftover debug output, no secrets, no stray files.

   Small issues you fix through the micro-edit exception or a haiku follow-up; a wrong direction goes back with a
   corrected brief. For high-risk changes, the single review agent from rule 3 comes on top of your review, never
   instead of it.
3. **Run the gate commands yourself and paste the real output.** No green, no success. A red Stop hook is still yours
   to fix. If **vet** is installed, it checks the staged diff at commit time; that does not replace your review.
4. **Re-verify each factual claim** you made in the previous turn.
5. **Update living docs** the way the repo defines them (with **snapshot**, when installed, for SNAPSHOT.md).
6. **Fix inconsistencies inside the change set only.** No scope creep.

Agent reports and living docs can be wrong or stale. Verify against the code before acting on them, and always before
committing.

## 8. Close the phase: stop agents, don't just tell them

When an agent's work has passed review and the gate, and no same-domain work remains in the phase, stop it with the
harness's stop tool (TaskStop in Claude Code). A stand-down message leaves it idle-pinging, and the pings pile up.

**Stopping is irreversible** (the agent and its context are gone). For UI and design work, "phase closed" means the
user has seen and accepted the result, not that the report verified. Keep a design agent idle until visual approval,
because design feedback loops are the norm.

## 9. Only files persist

Agents live and die with the session. Within a session you can wake a finished agent; next session they are all gone.
A prose team roster revives nobody. The only durable state is files: living docs, memory, and `.claude/agents/`
definitions. Anything that must survive the session goes into a file before the session ends.

## 10. Collision handoff: yours to re-dispatch

The rule for workers belongs in the repo's CLAUDE.md, because it binds every agent: on a concurrent-edit collision,
stand down from that file but never drop the work silently. Emit a PENDING CHANGES list (file path + one line each),
then re-apply it once the file frees up or hand it to the main agent.

Your half: every PENDING CHANGES list that reaches you gets re-dispatched or explicitly closed with the user. A
dropped change nobody re-requests is the most expensive failure there is.

## 11. Commits, worktrees and safety rails

- **Commits need the user's explicit approval.** Propose scope + message, then wait. On the main working tree agents
  never commit; only you commit, after approval.
- **Worktrees need the user's approval too.** Ask before creating them, naming which tasks get one and why (usually:
  files that cannot be split between parallel agents). Once approved, an agent may commit inside its own worktree
  branch. Bringing that branch into the main branch is still a commit proposal that waits for approval, after review
  and the gate have run on the merged result.
- **Nobody pushes.** Not agents, not external workers, not you, not from a worktree. Pushing is the user's.
- **Propose a commit after every completed phase.** Never accumulate hours of uncommitted multi-agent work.
- **Don't stack waves on a pending proposal.** While a proposal awaits approval, start no work on the same files; two
  waves on the same keys make the commits impossible to split. If you truly must, say up front: "these commits will
  merge."
- **Shared hot files** (locale files, configs): agents merge keys, never overwrite the whole file, never `git checkout`
  them.
- **Irreversible or external actions** (delete, publish, spend) are never delegated. Workers prepare; you or the user
  decide.
