# Old store redirects

`redirects.json` is the reviewed inventory of old paths. It is empty because no verified old URL list was supplied. Do not guess customer-facing legacy URLs.

After exporting the old store's URL inventory, add entries with `source` and `destination`, both site-relative paths, for example an actually verified old product path to `/products/business-cards`. Next.js applies permanent redirects (HTTP 308, equivalent permanent SEO semantics). If the migration specifically requires HTTP 301, configure these same entries as 301 redirects at the hosting proxy; Next's permanent redirects use 308.

Never redirect the entire old catalog to the homepage. Preserve query strings and test each old URL against the intended new product. Changing this file requires a rebuild.
