import fs from "node:fs";

const t = fs.readFileSync("reference/live-site.html", "utf8");
const slugs = new Set();
for (const m of t.matchAll(/\/collections\/([a-z0-9-]+)/g)) slugs.add(m[1]);
console.log("collections:", [...slugs].join(", "));
const names = new Set();
for (const m of t.matchAll(/"name":"([^"]{2,80})"/g)) names.add(m[1]);
console.log("names:", [...names].slice(0, 80).join(" | "));
