# Matba3ty team

Describe a goal in a new Matba3ty session. For example, “Review the flyer ordering journey for a first-time customer. Show where they might choose the wrong stock.” The default `matba3ty` agent routes work, reconciles evidence, arranges independent review and reports the decision. Existing sessions can retain a previously selected agent. The eight commands explicitly select the Orchestrator.

| Commands | Main work |
| --- | --- |
| `/audit`, `/ux`, `/research` | Priorities, buyer behavior, market evidence |
| `/design`, `/visual-qa` | Brief and composition, RTL states, actual image review |
| `/commercial` | Quotes, margin assumptions, conversion and reorder checks |
| `/implement`, `/release-check` | Scoped changes and independent review, local release evidence |

See `agents/matba3ty.md` for the routing matrix. Command bodies live in `workflows/` and are referenced by `opencode.json` in this directory. The root owner configuration is separate. Keep the primary responsible for shell work, Git, handoff and permissions. For an approved implementation, assign explicit non-overlapping paths. Reviewers receive evidence paths. Product and commerce can read public sources. The primary owns documentation lookups and any authorized integration use.

## Project skills

| Skill | Output |
| --- | --- |
| `mb-discovery` | Customer task, competitor comparison, evidence ranking and experiment |
| `mb-art-direction` | Physical sample treatment, RTL hierarchy, component states and correction cycle |
| `mb-browser` | Repeatable phone and desktop screenshots, keyboard state and accessibility results |
| `mb-prepress` | Print job ticket, compatibility questions, artwork and proof checks |
| `mb-quoting` | Quantity and cost reconciliation, B2B terms and repeat-order validation |
| `mb-next-store` | Next.js, React, technical SEO and rendering review |
| `mb-pwa` | Installation, worker update, offline recovery and device evidence |
| `mb-data-integrity` | Privacy, authoritative records, payment and recovery checks |
| `performance`, `core-web-vitals` | Repeatable measurement and diagnosis of loading, interaction and layout stability |

Fourteen skills were written for this project. The six additions cover business facts, admin workflows, storefront publishing, search content, Arabic manuals and release verification. The two performance skills and references come from [Web Quality Skills](https://github.com/addyosmani/web-quality-skills/tree/afa8da942115f2961fdbfa80807ea0b232ff6c00/skills) under `skills/LICENSE-web-quality`; their cache/framework examples were adapted to current project rules. Existing accessibility, design system, frontend, research, React and SEO skills remain available. See `docs/development/opencode-skills-inventory.md` and `.opencode/skills-lock.json`. Imported guidance never overrides project policy.

## Verification and maintenance

From the project root, `& .\.opencode\tools\verify-team.ps1` checks the live service using the current directory as its scope. It compares representative rules, registered skills, commands, loaded bindings and models. It sends no model prompts. The Qwen check reads only local model metadata. A matching ID does not prove inference. For a live delegation check use the fictional flyer case in REPORT.md. For local browser evidence use `node .opencode/skills/mb-browser/capture.cjs`. It renders `public/offline.html` with local assets. A separate fictional demo is required to test interactive application routes.

Agents inherit the session model. Check the selected model's current image and tool capabilities before assigning visual review; a historical default profile is not evidence of current execution. Use a matching running local Qwen profile only for bounded text tasks in local sessions. Never switch a local session to a remote service for convenience. Context7 and Figma use official endpoints. Keep private content local; Figma edits remain blocked for the primary. Keep account details outside Git.

Superdesign is isolated under `tools/superdesign` with a pinned lockfile. Use `DO_NOT_TRACK=1` in its process environment. Check the local `node_modules/.bin/superdesign.cmd` version and `auth status --json` with output limited to the authenticated flag. For owner-requested sign-in use `login` interactively and let the owner complete the browser flow. Never put credentials or login links into the handoff. Do not send design content or consume credits without authorization.

The pre-upgrade copy is ignored at `.data/opencode-backups/opencode.json.pre-matba3ty-team`. The root file was restored from that copy. For rollback preserve current owner changes and use the scoped team commit as the inventory. The overlay and team folders are separate from application sources. The previous release ZIP excludes the team setup.

Sources checked on 14 December 2026 include the OpenCode V2 [configuration](https://opencode.ai/docs/config/), [agents](https://opencode.ai/docs/agents/), [permissions](https://opencode.ai/docs/permissions/), [commands](https://opencode.ai/docs/commands/), [skills](https://opencode.ai/docs/skills/), [MCP](https://opencode.ai/docs/mcp-servers/), [models](https://opencode.ai/docs/models/) and [API](https://opencode.ai/docs/build/api/) guides, [Superdesign](https://superdesign.dev/llms.txt), [its CLI package](https://www.npmjs.com/package/@superdesign/cli), [Playwright](https://playwright.dev/), [Figma](https://developers.figma.com/docs/figma-mcp-server/) and [Context7](https://context7.com/).
