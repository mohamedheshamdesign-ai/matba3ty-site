---
name: mb-search-content
description: Maintain Matba3ty bilingual technical SEO, printing guides, AEO/GEO/AIO facts, crawler policy and evidence-based Egyptian keyword mapping.
---
Activate for metadata, guides, links, schema, crawlers or indexing. Resolve paths from the repository root.

## Method
1. Read DIRECTIVE.md and docs/seo/indexing-and-crawler-policy.md, technical-seo-audit.md, egyptian-keyword-strategy.md and aeo-geo-aio-strategy.md. Public pre-launch remains noindex.
2. Trace src/lib/discoverability.ts, src/app/robots.ts, sitemap.ts and page metadata. Public access, crawling and indexing are distinct; protect private routes independently of robots.
3. Use dated first-party Google/Bing/OpenAI guidance. Separate search discovery from training consent. Never promise citations from llms.txt or arbitrary metadata.
4. Map Arabic, Egyptian phrasing and English terms by actual intent. Report volumes/rankings only with evidence. Have mb-print review GSM, bleed, finishing and artwork explanations.

## Quality and common mistakes
Do not fabricate prices, availability, reviews, branches or timing in copy/schema. Do not claim a complete English equivalent where only a guide exists. Keep canonical, language, HTTP status and content coherent.

## Verification
Run tests/discoverability.test.ts and inspect initial HTML, titles, canonical, robots headers, structured data, sitemap and links. Record source dates and inaccessible steps. Request independent QA; later field data is needed for rankings and AI citations.
