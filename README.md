# skills

Claude Code plugins: skills and output styles for everyday agent work.

| Plugin | Type | What it does |
|---|---|---|
| [exact](exact/) | output style | Short replies that keep every number, condition, caveat and verification status. Two styles: **Exact** and **Exact Dense**. |
| [snapshot](snapshot/) | skills | Writes and syncs `SNAPSHOT.md`, a code-verified picture of what a product does right now, with an optional script that indexes constants and exports. **codemap** makes `CODEMAP.md`, a map of files and exports, only when you ask. |
| [dive](dive/) | skills + hook | Read-only code inspection: **vet** checks the staged diff before every commit (a hook asks for it), **audit** gives a milestone a Go / No-go verdict, **dive** reviews any scope through a lens (correctness, simplify, or a topic like analytics or i18n). |
| [playbook](playbook/) | skills | Working methods for agents: **fable-playbook** plans, breaks down and verifies any multi-step task, **debug** is a reproduce, isolate, fix and confirm flow for bugs, **delegation-brief** is a template for handing work to subagents and checking what comes back, **orchestration** runs a team of agents over a session, **prd-guide** structures a PRD for a new product or SaaS. |
| [handoff](handoff/) | skill + hooks | Carries work across sessions: asks for a written handoff when the context gets large, and loads the last handoff when the next session starts. |
| [collision](collision/) | hooks | For several sessions in one checkout: tells an agent when another session edited the file it is reading, and stops one edit made on a copy that predates the other session's change. |
| [i18n](i18n/) | skill + hook + scripts | Mechanical checks for JSON translations: compares an edited locale file with the source language, and lists missing, unused and untranslated keys. |

## Install

Add the marketplace once:

```bash
claude plugin marketplace add Ted2xmen/skills
```

Then install what you need:

```bash
claude plugin install exact@ted2xmen-skills
claude plugin install snapshot@ted2xmen-skills
claude plugin install dive@ted2xmen-skills
claude plugin install playbook@ted2xmen-skills
claude plugin install handoff@ted2xmen-skills
claude plugin install collision@ted2xmen-skills
claude plugin install i18n@ted2xmen-skills
```

Update later with `claude plugin update`.

Each plugin's README also shows how to install it by copying files, without the marketplace.

## Requirements

- Claude Code with plugin support. See [installing plugins](https://code.claude.com/docs/en/plugins/install).
- `dive`: the commit gate needs `bash`, `git` and `jq`. Without `jq` the gate lets every commit through.
- `handoff`: the hooks need `bash` and `jq`. Without `jq` they do nothing.
- `collision`: the hooks need `bash` and `jq`. Without `jq` they do nothing.
- `i18n`: the scripts need `node` 18 or newer. Without `node` the hook does nothing.
- `snapshot`: the optional code index needs `node`, and `typescript` installed in the project it scans.

The scripts make no network calls and need no API key.

## Use

Skills load on their own when a task matches. You can also ask for one:

| Plugin | Try |
|---|---|
| exact | `/output-style Exact` |
| snapshot | "take a snapshot", "sync the snapshot", "update the codemap" |
| dive | "vet this", "audit the last 5 commits", "what can I delete in the sync module" |
| playbook | "use the fable playbook for this", "debug this failing test", "write a delegation brief", "orchestrate this with an agent team", "write a PRD for this idea" |
| handoff | "write a handoff", "continue from the last handoff" |
| collision | nothing to ask: it works when two sessions touch the same file |
| i18n | "audit the translations", "which keys are missing in German" |

## Layout

```
.claude-plugin/marketplace.json   the plugin list
<plugin>/
  .claude-plugin/plugin.json
  output-styles/, skills/, hooks/ the plugin's files
  README.md
  LICENSE
LICENSE
```

Every skill is plain Markdown: read it before you install it.

## Contributing

Issues and pull requests are welcome. Keep a change to one plugin, keep skills free of project-specific names and
paths, and run `claude plugin validate .` before you open a pull request.

## License

MIT. See [LICENSE](LICENSE).
