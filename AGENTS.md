# Project rules
- Use plain English for owner replies, terminal messages, code, comments, documents and commits. Use Arabic RTL for the product UI.
- Follow MASTER_PROMPT.md where it supersedes PROMPT.md. Run lint, type checking, unit and browser tests, and build at each checkpoint.
- Ask before spending money or deploying. Record missing external inputs in NEEDS.md and continue independent work.
- Never print, commit or send secrets. Do not open .env.local unless the owner asks.
- Use only fake test data.
- Work only inside this folder. Ask before deleting files or running unfamiliar commands.
- Keep PROGRESS.md current. Commit after each working phase.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
