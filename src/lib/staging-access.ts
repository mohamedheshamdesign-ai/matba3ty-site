// Shared by the provider's edge gate and the application data boundary.
export const stagingNotice = "STAGING ENVIRONMENT — DEMO ONLY — NO REAL PAYMENTS OR ORDERS.";
type Access = { origin: string; password: string; project: string };
const encoder = new TextEncoder();
const hex = (value: ArrayBuffer) => Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2, "0")).join("");
const key = (password: string) => crypto.subtle.importKey("raw", encoder.encode(password), {name:"HMAC",hash:"SHA-256"}, false, ["sign","verify"]);
const sign = async (config: Access, value: string) => crypto.subtle.sign("HMAC", await key(config.password), encoder.encode(`${config.origin}:${config.project}:${value}`));

const publicAssets = new Set([
  "/robots.txt", "/manifest.webmanifest", "/sw.js", "/offline.html",
  "/shop/icon-180.png", "/shop/icon-192.png", "/shop/icon-512.png",
  "/fonts/arabic-regular.woff2", "/fonts/arabic-bold.woff2",
  "/fonts/latin-regular.woff2", "/fonts/latin-bold.woff2",
]);
export const cookie = "__Host-mt-preview";
const lifetime = 12 * 3600;
export const headers = {
  "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
  "Cache-Control": "private, no-store",
};

const maxPasswordFormBytes = 512;
async function readPasswordForm(request: Request): Promise<string | undefined> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxPasswordFormBytes)) {
    void request.body?.cancel().catch(() => undefined);
    return;
  }
  if (request.bodyUsed) return;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = request.body?.getReader();
    if (!reader) return length === null || Number(length) === 0 ? "" : undefined;
    const bytes = new Uint8Array(maxPasswordFormBytes);
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > maxPasswordFormBytes - size) {
        // Cancellation must not delay denial if the source fails or never settles.
        void reader.cancel().catch(() => undefined);
        return;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    if (length !== null && Number(length) !== size) return;
    return new TextDecoder().decode(bytes.subarray(0, size));
  } catch {
    if (reader) void reader.cancel().catch(() => undefined);
    return;
  } finally {
    reader?.releaseLock();
  }
}

// A misconfigured preview must explain itself in Arabic instead of an
// empty 503 that browsers render as a broken page (owner hit this on
// 2026-12-25). No configuration detail is disclosed.
export function previewMisconfigured() {
  return new Response(`<!doctype html><html lang="ar" dir="rtl"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>مطبعتي | معاينة غير مجهزة</title>
    <style>body{margin:0;background:#fafbfe;color:#172039;font:1rem/1.65 system-ui}main{max-width:24rem;margin:10vh auto;padding:1.25rem}</style></head>
    <body><main><h1>مطبعتي | معاينة غير مجهزة</h1>
    <p>نسخة المعاينة دي إعداداتها ناقصة فمش هتفتح. الموقع الحي شغال عادي على matba3ty.store، ودي مش مشكلة في الموقع نفسه.</p>
    </main></body></html>`, {
    status: 503, headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" },
  });
}

function promptForPassword(failed: boolean) {
  return new Response(`<!doctype html><html lang="ar" dir="rtl"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>مطبعتي | معاينة خاصة</title>
    <style>body{margin:0;background:#fafbfe;color:#172039;font:1rem/1.65 system-ui}main{max-width:24rem;margin:10vh auto;padding:1.25rem}header{background:#172039;color:white;text-align:center;padding:.6rem;font:bold .8rem/1.6 system-ui}input,button{display:block;box-sizing:border-box;width:100%;padding:.8rem;border:1px solid #646c80;border-radius:8px;font:inherit;margin:.4rem 0 1rem}button{background:#172039;border:none;color:white;font-weight:bold;cursor:pointer}</style></head>
    <body><header lang="en" dir="ltr">${stagingNotice}</header><main><h1>مطبعتي | معاينة خاصة</h1>
    <p>للتجربة فقط. استخدم بيانات وملفات وهمية. مفيش دفع أو طلبات حقيقية.</p>
    ${failed ? '<p role="alert">كلمة مرور المعاينة غير صحيحة. حاول تاني.</p>' : ""}
    <form method="post"><label>كلمة مرور المعاينة<input type="password" dir="ltr" name="password" autocomplete="current-password" maxlength="128" required></label><button>افتح المعاينة</button></form></main></body></html>`, {
    status: 401, headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'" },
  });
}

export async function validTicket(config: Access, value?: string) {
  const ticket = value?.match(/^(\d{10})\.([a-f0-9]{64})$/);
  if (!ticket || Number(ticket[1]) <= Math.floor(Date.now()/1000)) return false;
  const signature = Uint8Array.from(ticket[2].match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", await key(config.password), signature, encoder.encode(`${config.origin}:${config.project}:access:${ticket[1]}`));
}

export async function gate(request: Request, config: Access) {
  const {origin, password, project} = config;
  const url = new URL(request.url);
  const path = url.pathname;
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(password) || !/^[a-z0-9]{20}$/.test(project) ||
      !(/^https:\/\/preview--[a-z0-9-]+\.netlify\.app$/.test(origin) ||
        /^https:\/\/matba3ty-site-[a-z0-9-]+\.vercel\.app$/.test(origin)))
    return previewMisconfigured();
  if (url.origin !== origin) return new Response(null, { status: 403, headers });
  const read = request.method === "GET" || request.method === "HEAD";
  if (read && publicAssets.has(path)) return;
  if (path === "/sitemap.xml" || path.startsWith("/api/v1/paymob") || path === "/api/v1/setup")
    return new Response(null, { status: 404, headers });
  const now = Math.floor(Date.now() / 1000);
  const ticket = request.headers.get("cookie")?.split(/;\s*/).find(item=>item.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
  if (await validTicket(config,ticket)) return;
  if (path.startsWith("/api/") || path.startsWith("/_next/") || request.headers.has("rsc"))
    return Response.json({ error: "افتح الموقع من جديد لتسجيل دخول المعاينة." }, { status: 401, headers });
  if (read) return promptForPassword(false);
  if (request.method !== "POST" || request.headers.get("origin") !== origin ||
      request.headers.get("content-type") !== "application/x-www-form-urlencoded")
    return new Response(null, { status: 403, headers });
  const body = await readPasswordForm(request);
  if (body === undefined) return new Response(null, { status: 403, headers });
  const value = new URLSearchParams(body).get("password") ?? "";
  if (!await crypto.subtle.verify("HMAC", await key(password), await sign(config,`check:${value}`), encoder.encode(`${origin}:${project}:check:${password}`))) return promptForPassword(true);
  const expires = now + lifetime;
  const signature = hex(await sign(config, `access:${expires}`));
  return new Response(null, {status:303,headers:{ ...headers, Location:url.href,
    "Set-Cookie":`${cookie}=${expires}.${signature}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${lifetime}` }});
}
