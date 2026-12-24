# collision

For when several Claude Code sessions work in the same checkout. It tells an agent that a file was changed by
another session, so the agent keeps that work instead of writing over it.

Claude Code already refuses to edit a file that changed after the agent read it. But its message blames "the user
or a linter", so the agent reads the file again and carries on with its own plan, sometimes undoing what the other
session just did. This plugin adds the missing fact: who changed the file, and that the change is someone's work in
progress.

1. **Session B edits `api.ts`.** A hook records it.
2. **Session A reads `api.ts`.** A hook adds one note next to the contents: another session edited this file 4 min
   ago, keep its change, and tell the user if yours conflicts with it.
3. **Or session A edits `api.ts` from the copy it read earlier.** A hook stops that one edit with the same
   explanation and asks for a fresh read. The retry goes through.

Each outside edit is reported once per agent. After the agent has read the file again, there is nothing more to say
until someone else edits it again.

## What is in it

| Part | Runs | Does |
|---|---|---|
| `record.sh` | after every `Read`, `Edit`, `Write`, `NotebookEdit` | Records who read or edited which file. After a read, adds the note if someone else edited the file since this agent last saw it |
| `guard.sh` | before every `Edit`, `Write`, `NotebookEdit` | Stops the edit once if someone else edited the file since this agent last read or edited it |

There is no skill: the two hooks carry the instructions in their messages.

"Someone else" is another session, or another agent in the same session. A subagent and its parent count as two
parties, and so do two subagents.

The hooks never stop a session. Each stop clears itself, and without `jq`, or on an internal error, the hooks do
nothing.

## Install

```bash
claude plugin marketplace add Ted2xmen/skills
claude plugin install collision@ted2xmen-skills
```

Install it at user scope, so that every session on the machine takes part. A session without the plugin is
invisible to the others.

The hooks need `bash` and `jq`.

## Settings

Set these as environment variables, for example under `env` in `~/.claude/settings.json`:

| Variable | Default | Meaning |
|---|---|---|
| `COLLISION_MODE` | `block` | `warn` replaces the stop with a note. `off` disables the plugin |
| `COLLISION_WINDOW` | `1800` | Seconds an edit stays worth reporting. Older edits are ignored and later removed |
| `COLLISION_DIR` | `~/.claude/collision` | Where the registry file lives. Sessions must share it to see each other |

Prefer `block`. In `warn` mode the note reaches the agent together with the result of the edit, which is after the
edit was attempted.

## Good to know

- **Only the file tools are seen.** A file changed through the shell (`sed`, a redirect, `git checkout`, a
  formatter) is not recorded, so no other session hears about it from this plugin. Claude Code's own check still
  refuses an edit on a file that changed after it was read.
- **One machine, one user.** The registry is a local file. Sessions in containers, on other machines or under
  another user do not share it.
- **Git worktrees are separate checkouts.** The same file in two worktrees has two paths, and that is not a
  collision. A directory reached through a symlink counts as the same file. A file that is itself a symlink
  does not.
- **After `/clear`, your own earlier edits can look like another session's**, if `/clear` starts a new session id.
  You get one note per file.
- **The registry holds file paths, session ids and times**, not file contents. It trims itself. Delete
  `~/.claude/collision` at any time to reset it.
- A path that contains a tab or a line break is skipped.

## License

MIT
