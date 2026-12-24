---
name: i18n-audit
description: >
  Use when checking or cleaning up JSON translation files: missing keys, unused keys, untranslated values,
  placeholders that differ between languages, or before a release in several languages. Runs a script, then helps read
  its report. Triggers: "audit the translations", "which keys are missing", "are all strings translated", "find unused
  i18n keys".
---

# i18n audit

A script does the comparing. Your part is to run it, tell real problems from false ones, and fix what the user asked for.

## 1. Run it

From the project root:

```bash
node <this skill's folder>/../../scripts/i18n-audit.js . [--ignore old,examples] [--all]
```

- The source language is `en`. For another one, set `I18N_SOURCE`, for example `I18N_SOURCE=de`.
- Leave out folders that hold old copies or examples with `--ignore`. They hide unused keys and add false missing ones.
- To check single files: `node <this skill's folder>/../../scripts/locale-gate.js FILE...`

## 2. Read the report

| Section | Trust it? | Do |
|---|---|---|
| MISSING | mostly: the code asks for this exact key | Open the call. If it has a default value or the key lives elsewhere, it is not a problem. Otherwise add the key to the source language |
| UNUSED | **no, only a list of candidates** | Search the code for the last part of the key and for places that build keys. Delete only what you confirmed, and only if the user asked for a cleanup |
| MISSING FILES, missing keys per locale | yes | Translate them |
| extra keys per locale | yes | Often a renamed key: look for the new name in the source before you delete |
| placeholders differ | yes, this breaks at run time | Restore the exact token. Never translate the name inside it |
| same as source | no: names and short words are often equal | Translate only what is ordinary text |
| GLOSSARY | no: inflected forms are listed by mistake | Read the sentence before you change it |

If a note in the report says a list is not reliable, tell the user that instead of acting on the list.

## 3. Fix

- Add keys to the source language first, then to every locale.
- Merge into a locale file. Never rewrite the whole file, and never reorder it.
- Keep placeholders, line breaks and markup exactly as they are in the source.
- Plural forms follow the target language, not the source: Japanese needs only `other`, Polish also needs `few` and
  `many`.
- Do not translate names, brands or the terms in `glossary.json` your own way.
- Run the script again when you are done.

## 4. Report

The counts before and after, what you fixed, what you left and why, and which translations a native speaker should
read. The script checks structure, not whether a translation is good. Say so.
