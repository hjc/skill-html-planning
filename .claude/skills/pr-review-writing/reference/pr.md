# `pr` mode — the GitHub PR

Writes the PR title and Markdown body. It opens or updates the PR only when the caller asked to; otherwise it stops at the body file. The body is what a reviewer needs before the diff and nothing more.

## Title

`<type>: <item> + <item> + …`

- **`<type>` is the branch's type**, the segment before `--` in `<type>--<slug>`: `feat--` → `feat`, `fix--` → `fix`. A branch outside that convention takes the prefix its changes would get as a commit (`feat`, `fix`, `docs`, `refactor`, `chore`).
- **One item per major change**, most significant first, joined by ` + `. Similar changes group into one item.
- **A user-facing behaviour is named in Title Case**, as a user would call it (`Plans Outside .claude Load`). **A literal identifier is named as written**: a command, flag, schema key or component (`planr index`, `--where`, `pairs`, `plan-diagram`).
- **Noun phrases, not sentences.** No trailing period, no PR number, no ticket id.
- **At most 15 words**, the prefix included. Over budget, merge related items, then drop the least significant. Docs, release-note bumps and tidy-ups never earn an item unless they are the whole branch.

| Branch | Title |
|---|---|
| a feature branch that adds a command, a schema key and a cross-document check | `feat: planr index + schema pairs + blocker cycles` |
| a fix branch that makes plans render outside `.claude` and adds a command to migrate old ones | `fix: Plans Outside .claude Load + planr loader` |
| a docs-only branch | `docs: planr Command Reference` |

## Body

Five sections, each an H2 (`## What this introduces`), in this order:

1. **What this introduces**: 2–4 sentences on what the branch adds and why, as a finished thing. A stacked branch says what it stacks on (`Stacked on fix--plan-loader (#11).`). A branch that bumps the release says which version.
2. **The load-bearing changes**: the themes, grouped by behaviour, each naming its primary files and functions with a line anchor (`planr.js:3025`, `runQuery`). Close with the docs the branch keeps in step (`SKILL.md`, `README.md`, `CLAUDE.md`, the release notes).
3. **Where to focus review**: the 2–3 places judgment is genuinely required, each with a `file:line` anchor and a concrete question.
4. **What it does not do**: deliberate omissions and filed follow-ups, including docs on another open branch that will need updating once both merge.
5. **Notes**: test status as observed (`npm test`, and `npm run verify:runtime` / `verify:loader` when they apply), and anything blocked on the author.

End the body with the attribution line the session's instructions give for pull requests; omit it when they give none.

## Opening the PR

Write the body to `.tmp/pr-body.md` (`.tmp/` is gitignored). **Push, open or edit the PR only when the caller asked to open or update it**; when they asked only for a title, description or body, stop here and return the title and the body. When asked, push the branch and open the PR against the base reconnaissance found:

```bash
git push -u origin <branch>
gh pr create --base <base> --head <branch> --title "<title>" --body-file .tmp/pr-body.md
```

An existing PR is updated with `gh pr edit <number> --title "<title>" --body-file .tmp/pr-body.md`. Report the PR URL.

## Checks

- The title follows the format above and fits the word budget.
- Every claim in the body traces to `git diff origin/<base>...HEAD`.
- Every line anchor points at the line as it stands on the branch head.
- No process narration: re-read for phrases like "I swept", "after several", "originally", "iteration", "turned out".
- The test status is what was observed, or says it was not run.
