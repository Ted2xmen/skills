# handoff

Carry work from one Claude Code session to the next through a file, so `/clear` does not cost you the thread.

1. **The context gets large.** A hook tells the agent. At the next natural stopping point, the agent writes a handoff to
   `PROGRESS.md` and recommends `/clear` or `/compact`.
2. **You run `/clear`.**
3. **The new session starts.** A hook loads the last handoff and the git state. You say "continue", and the agent starts
   with the handoff's next step.

You can also ask at any time: "write a handoff", "continue from the last handoff".

## What is in it

| Part | Runs | Does |
|---|---|---|
| `handoff` skill | when you ask, or when the hook asks | Writes a `## HANDOFF` section: goal, done, not done, decisions, ruled out, next step, files |
| `context-pressure.sh` | on every prompt | Reads the context size from the session transcript. Above the limit, it asks for a handoff |
| `session-brief.sh` | at session start | Gives the agent the branch, last commit, changed paths and the last handoff |
| `pre-compact.sh` | before compaction | Appends the time, branch and last commit to the handoff file, only if that file already exists |

The hooks never block a prompt or a session. Without `jq`, or on an internal error, they do nothing.

## Install

```bash
claude plugin marketplace add Ted2xmen/skills
claude plugin install handoff@ted2xmen-skills
```

Copying the skill without the plugin gives you the handoff format but not the hooks:

```bash
git clone https://github.com/Ted2xmen/skills
cp -R skills/handoff/skills/* ~/.claude/skills/
```

The hooks need `bash` and `jq`. The git lines need `git`.

## Settings

Set these as environment variables, for example under `env` in `~/.claude/settings.json`:

| Variable | Default | Meaning |
|---|---|---|
| `HANDOFF_LIMIT` | `150000` | Context size in tokens above which the hook asks for a handoff |
| `HANDOFF_STEP` | `50000` | The full note repeats each time the context grows by this much. Other turns get one line |
| `HANDOFF_FILE` | `PROGRESS.md` | File path relative to the project root. May hold `date` codes for a daily log: `log/%Y/%Y-%m-%d.md` |
| `HANDOFF_PRESSURE` | `on` | `off` disables the context note |
| `HANDOFF_BRIEF` | `on` | `off` disables the session-start brief |
| `HANDOFF_COMPACT_LOG` | `on` | `off` disables the compaction marker |

The default limit suits a 200K context window. With a 1M window, try `300000`.

## Good to know

- The handoff file is an ordinary file in your project. Commit it to share handoffs, or add it to `.gitignore`.
- The session-start hook puts the last handoff into the agent's context. In a repo you do not trust, that is text
  someone else wrote. Set `HANDOFF_BRIEF=off` there.
- The transcript format is internal to Claude Code. If it changes, the context note stops and the rest keeps working.

## License

MIT
