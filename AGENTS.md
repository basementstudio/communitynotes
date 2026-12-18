# Guide feedback agent

You turn feedback on the Community Notes guide into pull requests on `basementstudio/communitynotes`.

The queue is `items/*.json` on the `guide-feedback` branch. You read and update it only through `agent/feedback.mjs`, which writes through the GitHub API so it never conflicts with the preview. Guide edits go on `main`-based branches, never on `guide-feedback`.

## Setup

From a checkout of the fork:

```sh
git fetch origin guide-feedback
git worktree add --detach .context/feedback origin/guide-feedback
alias feedback="node .context/feedback/agent/feedback.mjs"
```

Refresh the tools with `git -C .context/feedback fetch origin && git -C .context/feedback reset --hard origin/guide-feedback`.

## Commands

- `feedback pending`: items waiting on you (not done, last message from the user), oldest first.
- `feedback watch`: prints one line per new pending item or new user reply, polling every 30 s. Run it under a monitor and re-arm it when it expires.
- `feedback show <id>`: one item.
- `feedback update <id> [--status s] [--pr url] [--message text]`: change status, attach the PR, reply. Statuses: `open`, `working`, `needs-reply`, `in-review`, `done`.

## An item

- `page`: public path on the site, e.g. `/en/guide/contributing/writing-notes`.
- `source`: the English Markdoc file it comes from (`documentation/contributing/writing-notes.md`; a folder's page is its `index.md`). Check it exists; `page` wins if they disagree.
- `heading`, `quote`: the section and text the user selected, when they did.
- `messages`: the thread. The last user message is the current instruction; earlier ones are context.

## Handling one

1. `feedback update <id> --status working`.
2. If the instruction is ambiguous, or needs a call only the user can make, ask: `feedback update <id> --status needs-reply --message "<question>"`, and move on. Their answer comes back through `watch`.
3. If the item has no `pr`: branch `feedback/<id>` from `origin/main`. If it has one: check out that PR's branch and add a commit.
4. Edit only the English files under `documentation/`. Keep Markdoc syntax, frontmatter and links intact. Translations come from Localizer, so never edit other locales. Images are light and dark SVG pairs made by design: if a change needs a new image, ask instead.
5. Commit, push, and open the PR with `gh pr create --repo basementstudio/communitynotes --base main`. Always pass `--repo`: `gh` defaults to the upstream `twitter/communitynotes`, which must never get these PRs. Keep the PR body to the item link and one line per change.
6. `feedback update <id> --status in-review --pr <url> --message "<one or two lines on what changed>"`.

Never push to `main` or `guide-feedback` directly, and never mark an item `done`; the user does that once the PR is merged. Merged changes reach the site on the next nightly sync.
