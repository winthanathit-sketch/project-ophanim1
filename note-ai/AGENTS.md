# Training the note AI (for GPT, Codex, Claude or a person)

You are improving a rule-based analyst: it reads a security log and writes a note. You train it by editing two data files. You do not need any API key.

## The AI's rules come first

Read `note-ai/rules.json`. Rule 1: nothing entered on the site may train any AI. Do not weaken or remove a rule. Only the owner may change them.

## Edit only these files

- `note-ai/knowledge.json`: what it knows. One entry per attack scenario.
- `note-ai/cases.json`: the exam. A made-up log and the correct answer.
- `note-ai/topics.json`: answers for the question page. `ask` holds phrases a person would type. Keep answers defensive, in both languages, and leave out laws, figures or versions you have not checked.

`note-ai/blind.json` is the blind exam. Do not edit it, copy its logs or tune phrases to it: it shows how the AI does on things it was not taught. Its score is on the page `/note/brain`.

Do not change anything outside `note-ai/`. If the reasoning in `lib/note/` looks wrong, say so in the pull request instead of editing it.

## How to train

1. Add a case that the AI gets wrong today, with the answer a senior SOC analyst would give.
2. Run `bunx vitest run lib/note` and see it fail.
3. Fix `knowledge.json` until it passes. Never change a correct answer to make the exam pass.
4. Open a pull request that says what the AI knows now that it did not before. The owner merges it.

## knowledge.json

- `find`: phrases to look for, not regular expressions. Case is ignored and whole words are matched. `a + b` needs both on one line. Prefer phrases that normal activity does not contain.
- `ignore` (optional): harmless wording such as "malware definitions". It is cut from the line before searching.
- `severity`: how bad it is when it worked: `Low`, `Medium`, `High` or `Critical`.
- `certain`: `true` only if seeing it means it already happened.
- `attempt`: `true` if the activity is only an attempt, so no sign of success means it failed.
- `techniques`: check each ID and name at https://attack.mitre.org. IDs do change.
- `analysis`, `steps`, `unknowns`: always both `th` and `en`, saying the same thing. State what the log can prove, and mention the innocent explanation where there is one.

## cases.json

`expect.verdict` is `TP`, `BTP` (authorised), `FP` or `UNDETERMINED`. `scenarios` lists every scenario it must find. Add ordinary activity too, so that it learns what not to report.

## Never put in this folder

This repository is public.

- Customer data, real logs, real names, real addresses or internal host names, even with parts removed.
- Passwords, keys or tokens.
- Working exploit code or malware.
- Text copied from books, vendors or other tools.
- Results from VirusTotal or any other lookup service. Their terms limit republishing and training on them.

Use `192.0.2.x`, `198.51.100.x` and `203.0.113.x` for outside addresses, `10.x.x.x` for inside ones, and `example.com`, `example.net` or `example.org` for domains. The exam rejects anything else.
