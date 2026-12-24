# i18n

Mechanical checks for JSON translation files. Two Node scripts do the work: no model, no network, no dependencies.
They find structural mistakes. They do not translate, and they do not judge whether a translation is good.

| Part | Runs | Does |
|---|---|---|
| `locale-gate.js` | by a hook after the agent edits a translation file, or by hand | Compares the file with the source language: invalid JSON, missing keys, extra keys, placeholders and paragraph counts that differ |
| `i18n-audit.js` | when you ask, or in CI | Reports on the whole project: keys the code asks for but nobody defined, keys nobody uses, and the state of every translation file |
| `i18n-audit` skill | "audit the translations" | Runs the audit, and tells the agent which findings to trust and how to fix them |

## The hook

When the agent edits `tr.json`, the hook compares it with `en.json`. If they differ, the agent sees what is wrong and
fixes it. The edit itself is never undone. Problems that were there before are listed too, and the message tells the
agent to leave those alone if they are outside its task.

## What it understands

- **Layouts:** `locales/en.json` + `locales/tr.json`, `en-meta.json` + `tr-meta.json`, and
  `locales/en/common.json` + `locales/tr/common.json`. Any folder name works for the hook.
- **Languages:** any language code, such as `it`, `pt-BR` or `zh_Hant_TW`.
- **Placeholders:** `{{name}}`, `{name}`, `%{name}`, `%s`, `%1$@`, and the argument names of ICU plural and select
  messages.
- **Plurals:** `count_one` / `count_other` (i18next) and `count.one` / `count.other` (i18n-js, Rails). Each language
  needs the forms it uses, not the forms English has: Japanese only `other`, Polish also `few` and `many`.
- **Code:** `t('key')`, `t('ns:key')`, `i18nKey="key"`, `keyPrefix`, `` t(`errors.${code}`) ``, `t('errors.' + code)`,
  and keys named in other JSON files. Reads `.ts`, `.tsx`, `.js`, `.jsx`, `.vue`, `.svelte` and `.astro`.

## Install

```bash
claude plugin marketplace add Ted2xmen/skills
claude plugin install i18n@ted2xmen-skills
```

The scripts also work without the plugin, in any tool or in CI:

```bash
git clone https://github.com/Ted2xmen/skills
node skills/i18n/scripts/i18n-audit.js path/to/project
node skills/i18n/scripts/i18n-audit.js path/to/project --check   # exit 1 on missing keys or broken placeholders
node skills/i18n/scripts/locale-gate.js path/to/locales/tr.json
```

They need `node` 18 or newer. Without `node` the hook does nothing.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `I18N_SOURCE` | `en` | The source language. With `en`, `en-US` and `en-GB` count too |
| `I18N_GATE` | `on` | `off` disables the hook |

A `glossary.json` in the project root adds a terminology check:

```json
{ "workspace": { "de": "Arbeitsbereich", "tr": "çalışma alanı" } }
```

## Limits

- **UNUSED is a list of candidates.** The audit reads code as text. It cannot follow `t(variable)` or a key built from
  parts of an id. It says how many such calls it saw, and warns when the list looks unreliable.
- Only JSON. Not `.po`, `.strings`, `.arb`, YAML, or strings kept in `.ts` files.
- The hook sees the agent's Edit and Write tools, not files changed through the shell.
- Editing the source language triggers nothing. Run the audit to see which locales have to catch up.
- The old i18next plural format (`key_plural`) is compared as ordinary keys.

## License

MIT
