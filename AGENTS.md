# Project rules
- The full local transformation includes real dashboard-to-store publishing and product creation. Follow the latest `DIRECTIVE.md` and `PROGRESS.md`. Reuse the existing isolated demo without stopping other processes or starting duplicate servers.
- The owner requests automatic delegation for Matba3ty. For significant work, the Matba3ty Orchestrator selects relevant specialists and gets independent review of important changes. Follow `.opencode/agents/matba3ty.md` for routing and quality gates. Only the primary agent manages Git, progress, approvals and the final handoff. Specialists work only on their assigned slice and return evidence to the primary. The current request takes precedence over queued work.
- Use plain English for owner replies, terminal messages, code, comments, documents and commits. Use Arabic RTL for the product UI.
- Follow MASTER_PROMPT.md where it supersedes PROMPT.md. Verify each change with relevant local checks. Skip checks already completed on unchanged work. Production builds require explicit owner approval.
- Ask before spending money or deploying. Record missing external inputs in NEEDS.md and continue independent work.
- Never print, commit or send secrets. Do not open .env.local unless the owner asks.
- Use only fake test data.
- Preserve the existing protected staging preview and its data. Never reset or reseed it for tests. Verify a recoverable backup before any migration. Follow the latest staging-only limits in DIRECTIVE.md.
- Work only inside this folder. Ask before deleting files or running unfamiliar commands.
- First read AGENTS.md, DIRECTIVE.md, PROGRESS.md and NEEDS.md. Review REPORT.md, DEPLOY.md and Git status. Resume the first unfinished action. If blocked, continue the highest-priority safe local work.
- Update PROGRESS.md immediately after each step. Put the newest entry first with exact paths, checks and actual results, commit hash when available, blockers and next action. Record changes to the owner's instructions separately from the original brief in DIRECTIVE.md. Keep NEEDS.md and REPORT.md current.
- Review staged and unstaged paths before committing. Preserve legacy deletions, owner configuration, reference files and generated next-env.d.ts changes.
- Local commits are approved after each working phase. The latest owner request authorizes reviewed GitHub publication, necessary production-mode builds and the existing-domain pre-launch deployment. Follow DIRECTIVE.md for exact safeguards, preserve the protected preview, retain noindex and block real payments, dispatch and automatic customer messages. Run checks with fictional data. The requested Arabic manual is an explicit exception to the English-document default.
- Publish the intended `src/app` source from the reviewed release branch. Keep the primary working tree and owner configuration intact; reconcile retired root application paths only in the isolated release tree. Verify the actual public domain after cutover and never describe a localhost or provider review URL as the published domain.
- Current release handoff is at the top of `DEPLOY.md`, `REPORT.md` and `PROGRESS.md`. The 17 December launch uses `mohamedheshamdesign-ai/matba3ty-site` main; GitHub and narrow Netlify account reads work. True production/preview data isolation, complete recovery, runtime verification and actual-domain acceptance remain gates. Historical Netlify ready states do not clear the current launch. Do not request already-granted release approval. Preserve the old Easy Orders rollback and protected preview.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
