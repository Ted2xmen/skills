---
name: orchestration
description: >
  Use when one main agent runs several worker agents on code work over a session, in any agent tool (Claude Code,
  Codex or another): whether to use workers at all, routing tasks by tier, one writer per file, stopping or reusing a
  worker, the scope sweep and checks before a commit, commit and push permission, the final report. Has fallbacks for
  tools that cannot message, stop or start workers. Load it before starting or coordinating workers.
---

# Orchestration

For a main agent (the orchestrator) that plans the work, hands tasks to worker agents, checks what comes back and
reports to the user. The orchestrator owns the result. That does not depend on which model it runs on: it may not be
the strongest model in the session.

The rules use neutral verbs: **start** a worker, **message** it, **stop** it. Use whatever your tool calls them; if
it has no such thing, see the table near the end. Other skills are named where they help; every rule also works
without them.

## 1. First decide whether to use workers at all

- **Do it yourself** when you can finish in a handful of tool calls, when explaining the task takes longer than doing
  it, or when each step depends on what the last one found. Most small tasks end here: skip to rule 7 (checks) and
  rule 8 (commit).
- **Start workers** for tasks that are independent of each other and can run side by side, or for reading that would
  flood your own context.
- **One task, one worker.** If one worker can do it, use one. Never start a worker to re-check routine work.

## 2. House rules: read them, do not assume them

Everything specific to the stack or the user comes from the repo's rules file (`AGENTS.md`, `CLAUDE.md`, or whatever
your tool loads), not from this skill. Read it for:

- **Check commands:** type check, lint, tests, build. If none are declared, use the stack's standard ones and say which.
- **Tier map:** which model serves which tier, for example
  `Tiers: read-only = <model>, mechanical = <model>, judgment = <model>, decision = <model>`.
- **Commit rule:** ask before each commit, or commit once checks pass.
- **Living docs** the repo keeps (a code map, a snapshot, a change log) and how each is maintained.
- **Worker definitions,** if the tool has them: named worker types with their own instructions and model.

## 3. Route by tier

Route by what the task needs, then use the cheapest model that reliably handles that tier.

| Tier | Task shape | Who |
|---|---|---|
| Read-only | find, read, count, summarize, "where is X used" | cheapest model |
| Mechanical | an edit the brief states exactly: renames, listed changes, translations, config sets | cheap model |
| Judgment | a feature or fix in a clear scope, where the worker decides how | capable model |
| Decision | architecture, risky migrations, incident recovery, review of high-risk changes | strongest model available |

- **Mechanical or judgment:** if the brief can state the exact change, it is mechanical.
- **A weaker model needs a stricter brief:** exact files, exact change, exact stop condition. If you cannot write it
  that exactly, the task belongs one tier up.
- **The strongest model may be a worker.** Then ask it for the decision with its reasons, and check it as you would
  any report. Acting on the decision stays with you.
- **No tier map:** use the cheapest model you have for the first two tiers and your own model for the rest. Name the
  models in the report. With only one model, tiers still set how strict the brief is.
- **Set the model on every start** where the tool allows it. Do not rely on defaults.
- **A model is unavailable or out of quota:** judgment tasks move up a tier or wait, never down. Read-only tasks may
  go to another cheap model. Tell the user in one line.

**When a worker misses:**

1. Read why. If the brief left something out, fix the brief and send it to the same tier. If the brief was exact and
   the worker still got it wrong, send it one tier up.
2. That was round two. If it fails again, stop delegating the task. Account for what the failed rounds left in the
   files, then do it yourself or split it smaller.

A small gap in otherwise good work is not a miss. Fix it yourself (rule 7).

## 4. Brief every task

No worker starts without a written brief: goal, the context it cannot see, scope in and out, constraints, a done
condition you can check, the return format, and what to do if stuck. The `delegation-brief` skill has the template.
In a team run add:

- **The files it owns,** and the files it must not touch.
- **"Do not commit, push, install or delete"** unless that is the task.
- **How the report reaches you:** its final message, or a report file you name when the tool has no messaging. A
  report counts only when you have it.
- **The collision rule:** "If a file you are about to edit holds a change you did not make, stop. Do not overwrite it.
  Return a PENDING CHANGES list: file path and one line per change you still owe."
- **"Read the files."** A living doc or a summary you pass along is a pointer, not the truth.

A worker type that already carries the house rules needs only the task. Do not rewrite its instructions.

## 5. One writer per file

- Every writing worker owns a set of files. The sets do not overlap.
- If two tasks need the same file, run them in sequence, or give each worker its own worktree and bring the merged
  result through rule 7.
- Shared files (locale files, routes, config, lockfiles, generated code) have one owner per phase. Whoever edits one
  merges entries. Nobody overwrites the whole file or restores it from git.
- **Every PENDING CHANGES list that reaches you is yours:** send it out again or close it with the user. A change
  nobody re-requests is lost work.
- **If the user edits a file during the run,** that edit is intent. Re-read the file, keep the edit, tell the worker
  that owns the file or stop it, and adjust the plan. Never restore your version over the user's.

## 6. Stop, reuse or start fresh

| Situation | Do |
|---|---|
| Follow-up on the same files, or a fix to the worker's own output, soon after | **Message** the same worker |
| It is going the wrong way, looping, or working outside its scope | **Stop** it now |
| The plan changed and its task no longer exists | **Stop** it |
| The next task is unrelated, or its context is full of failed attempts | **Fresh** worker; the brief says what was tried |
| The work needs an independent view | **Fresh** worker, always. A reviewer must not be the author |
| Its work passed rule 7 and nothing in its area is left | **Stop** it |

- **Before you stop a worker that edits files,** find out what it already changed (`git status`, `git diff`). Keep the
  partial work and pass it on with a note, or revert it. Never leave half an edit unaccounted for.
- **Do not plan on resuming a stopped worker.** Some tools allow it, some do not.
- **A reused worker carries its whole history.** That costs tokens on every turn, and what it remembers about the
  code goes stale when someone else edits it. Reuse only for a short follow-up.
- **UI and design work** is finished when the user has seen the result, not when the report says so.

## 7. Before a commit: sweep, review, check

1. **Sweep the scope.** Run `git status --porcelain` and account for every changed, new and deleted file. Each belongs
   to a task and its owner. A file nobody owned is a finding: report it, then keep it on purpose or revert it. Never
   fold it silently into the commit. Name the user's own edits separately. Stage only what belongs to this commit.
2. **Read the diff yourself.** Every line a worker wrote, whatever the model. A report is a claim. Check that it does
   what the brief asked and nothing else, that it handles errors and edge cases, that it follows the repo's conventions,
   and that it leaves no weakened tests, debug output, secrets or stray files.
3. **Fix small gaps yourself:** one file, a few lines, and you already know the exact change. That costs less than
   another round. Anything you would have to investigate or design goes back with a corrected brief (rule 3).
4. **Run the check commands yourself** after the last edit and read the output. "Tests pass" from a worker is not a
   check. Red means not done. Do not skip hooks or turn a check off unless the user says so for this commit.
5. **High-risk changes** (migrations, auth, payments, data deletion, wide refactors) also get one fresh reviewer on the
   strongest model available, whoever wrote them. It sees the diff and the requirement, not the author's reasoning.
   Where installed, `vet` checks every staged diff and `audit` a milestone. Neither replaces your own read.
6. **Update the living docs** the way the repo defines.

## 8. Commit and push

- **Follow the user's commit rule.** With a standing permission (in the rules file, or given in this session), commit
  once the sweep and checks are green, and report the hash. With no rule, propose the commit and wait: what changed,
  the files, which checks ran, what is unverified, the message.
- **Commit or propose after every phase:** a set of independent tasks that ends in one commit. Do not pile up hours
  of uncommitted work from several workers.
- **While a proposal waits,** start no work on its files. Two waves in the same files cannot be split into two commits.
- **Workers do not commit,** except inside their own worktree branch when the brief says so.
- **Push, pull request, tag, release:** only when the user asks for that action. Workers never do these.
- **Irreversible or outside actions** (delete, publish, send, spend) are never delegated. Workers prepare; you or the
  user decide.

## 9. Your own context, and what survives the session

- Spend your context on decisions. Hand off large reads and ask for the conclusion with `file:line` evidence, in a
  short fixed shape. Do not paste a worker's full output into the next brief.
- On a long run keep the plan in a file: tasks, who owns which files, decisions, what is open.
- Workers end with the session. Only files persist. When your own context is getting full, write the state down before
  quality drops (the `handoff` skill has a format): done, verified, open, next step.

## 10. The report

One integrated report, not a bundle of worker reports:

1. **Outcome:** what exists now and where.
2. **Verified:** what you checked yourself, and how.
3. **Unverified:** what rests only on a worker's word.
4. **Open:** failed or skipped tasks, tasks that moved tier and why, PENDING CHANGES not yet applied, decisions for
   the user.

Do not describe the machinery unless the user asks. Never report "done" over a red check.

## When your tool lacks something

| Missing | Affects | Do instead |
|---|---|---|
| Messaging a worker | rules 4, 6 | The brief must be complete at the start. Results come back as the final output or a report file. To correct a worker, stop it or let it finish, account for its edits, then start a fresh one whose brief says what exists and what to change. To reuse, start a fresh one the same way. |
| Stopping a worker | rule 6 | Keep tasks small so a wrong run ends soon. Start nothing on its files until it returns. Then keep or revert its edits. If the user edits one of its files meanwhile, save that diff at once and reconcile when the worker returns: the user's lines win. |
| Choosing a worker's model | rule 3 | All workers run on one model. Use tiers only to set how strict the brief is. |
| Workers of any kind | all | Do the tasks yourself in sequence. Rules 2, 7, 8 and 10 still apply. For a high-risk change, say in the report that no independent review happened. |
| Worktrees | rule 5 | Run tasks that share files in sequence. |

## Quick version

1. Small task: do it yourself. Workers are for independent, parallel work.
2. Read the house rules: checks, tier map, commit rule.
3. Route by tier: read-only, mechanical, judgment, decision. Cheapest model that handles it.
4. Miss: fix the brief or go one tier up. Second miss: do it yourself or split it.
5. One writer per file. The user's edits are intent. No PENDING CHANGES list gets lost.
6. Account for a worker's edits before you stop it. Fresh worker for unrelated work and for every review.
7. Before a commit: account for every file, read the diff, run the checks yourself.
8. Commit by the user's rule. Push only when asked.
9. Report outcome, verified, unverified, open.
