# Old store redirects

`redirects.json` maps 23 product URLs, ten collections and three information pages found in the public store on 2026-12-14. The home page stays at `/`. The old sitemap returned HTTP 500. Compare with the owner's URL export before switching domains.

After exporting the old store's URL inventory, add entries with `source` and `destination`, both site-relative paths, for example an actually verified old product path to `/products/business-cards`. Next.js applies each entry with HTTP 301.

Never redirect the entire old catalog to the homepage. Preserve query strings and test each old URL against the intended new product. Changing this file requires a rebuild.
