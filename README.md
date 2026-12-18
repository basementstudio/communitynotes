# Guide feedback

Feedback on the Community Notes guide, queued for an agent. This branch holds only the queue and its tools; the guide itself is `documentation/` on `main`, which xcms imports nightly into communitynotes.x.com.

## Send feedback

1. In xcms, run `pnpm dev:communitynotes` (port 3000).
2. Here, run `node preview/server.mjs` and open http://localhost:4400/__feedback/.
3. Browse the guide on the left. Select text to quote it, write what should change, and send.

Each message becomes `items/<id>.json` on this branch, committed as you through `gh auth token` (or `GITHUB_TOKEN`). Replies from the agent and its PR link show up in the panel; answer there when it asks something, and mark an item done once its PR is merged.

`GUIDE_UPSTREAM` points the preview at another guide origin, `PORT` moves the preview. Needs Node 22 or later.

## Work the queue

An agent follows `AGENTS.md`.
