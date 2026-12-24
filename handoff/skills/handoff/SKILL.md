---
name: handoff
description: >
  Use to write a handoff before the session ends, before /clear or /compact, or when a context-pressure note asks for
  one, and to pick work up from the last handoff. Triggers: "write a handoff", "hand this off", "wrap up for the next
  session", "continue from the last handoff".
---

# Handoff

A handoff lets a session with no memory of this conversation continue the work. Write it to a file, not only to the chat.

## Write

1. Pick the file. Use the path a context-pressure note named. Otherwise run `date +"${HANDOFF_FILE:-PROGRESS.md}"` in
   the project root and use that path. Create the file if it is missing, and follow the project's own rules for it.
2. Check the state before you describe it: `git status`, and the result of the last test or build. Do not write "done"
   for something you did not verify.
3. Append this section at the end of the file. Never edit or remove earlier sections.

```markdown
## HANDOFF <YYYY-MM-DD HH:MM>

- **Goal:** what the user wants, in one or two sentences
- **Done:** what is finished, and how it was verified
- **Not done:** what is half-finished or unverified, and uncommitted changes
- **Decisions:** each choice and why
- **Ruled out:** what was tried or rejected, and why
- **Next step:** the first concrete action
- **Files:** the paths that matter, with a few words each
```

Rules:

- Keep the heading `## HANDOFF` exactly, and use no other `## ` heading inside the section. The session-start hook reads
  from that heading to the next `## `.
- Keep it under 60 lines. Leave out what the code or `git log` already shows.
- Never write secrets, tokens or personal data. The file may be committed.
- If you cannot write files, put the same section in a code block in your reply.

Then tell the user where the handoff is and how to continue: run `/clear`, then ask to continue from the last handoff.

## Continue

1. Read the last `## HANDOFF` section in the file. With a dated `HANDOFF_FILE`, use the newest file.
2. Check its claims against the code and `git status`. The repo may have changed since.
3. State in one line what you are continuing and anything that no longer matches. Then start with **Next step**.
