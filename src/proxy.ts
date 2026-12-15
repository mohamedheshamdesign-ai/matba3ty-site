import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isStaging, stagingNotice } from "./lib/staging";
import { stagingConfig } from "./lib/staging-server";

const publicAssets = new Set([
  "/robots.txt", "/manifest.webmanifest", "/sw.js", "/offline.html",
  "/shop/icon-180.png", "/shop/icon-192.png", "/shop/icon-512.png",
  "/fonts/arabic-regular.woff2", "/fonts/arabic-bold.woff2",
]);
const cookie = "__Host-mt-preview";
const lifetime = 12 * 3600;
const headers = {
  "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
  "Cache-Control": "private, no-store",
};

function promptForPassword(failed: boolean) {
  return new NextResponse(`<!doctype html><html lang="ar" dir="rtl"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>مطبعتي | معاينة خاصة</title>
    <style>body{margin:0;background:#fafbfe;color:#172039;font:1rem/1.65 system-ui}main{max-width:24rem;margin:10vh auto;padding:1.25rem}header{background:#172039;color:white;text-align:center;padding:.6rem;font:bold .8rem/1.6 system-ui}input,button{display:block;box-sizing:border-box;width:100%;padding:.8rem;border:1px solid #646c80;border-radius:8px;font:inherit;margin:.4rem 0 1rem}button{background:#97006c;border:none;color:white;font-weight:bold;cursor:pointer}</style></head>
    <body><header lang="en" dir="ltr">${stagingNotice}</header><main><h1>مطبعتي | معاينة خاصة</h1>
    <p>للتجربة فقط. استخدم بيانات وملفات وهمية. مفيش دفع أو طلبات حقيقية.</p>
    ${failed ? '<p role="alert">كلمة مرور المعاينة غير صحيحة. حاول تاني.</p>' : ""}
    <form method="post"><label>كلمة مرور المعاينة<input type="password" dir="ltr" name="password" autocomplete="current-password" maxlength="128" required></label><button>افتح المعاينة</button></form></main></body></html>`, {
    status: 401, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function proxy(request: NextRequest) {
  if (!isStaging()) return NextResponse.next();
  let config;
  try { config = stagingConfig(); } catch { return new NextResponse(null, { status: 503, headers }); }
  const { origin, password, project } = config;
  const path = request.nextUrl.pathname;
  if (request.headers.get("host") !== new URL(origin).host || request.nextUrl.protocol !== "https:")
    return new NextResponse(null, { status: 403, headers });
  const read = request.method === "GET" || request.method === "HEAD";
  if (read && publicAssets.has(path)) return NextResponse.next({ headers });
  if (path === "/sitemap.xml" || path.startsWith("/api/v1/paymob") || path === "/api/v1/setup")
    return new NextResponse(null, { status: 404, headers });
  const now = Math.floor(Date.now() / 1000);
  const mac = (value: string) => createHmac("sha256", password).update(`${origin}:${project}:${value}`).digest();
  const ticket = request.cookies.get(cookie)?.value.match(/^(\d{10})\.([a-f0-9]{64})$/);
  if (ticket && Number(ticket[1]) > now && timingSafeEqual(mac(`access:${ticket[1]}`), Buffer.from(ticket[2], "hex")))
    return NextResponse.next({ headers });
  if (path.startsWith("/api/") || path.startsWith("/_next/") || request.headers.has("rsc"))
    return NextResponse.json({ error: "افتح الموقع من جديد لتسجيل دخول المعاينة." }, { status: 401, headers });
  if (read) return promptForPassword(false);
  if (request.method !== "POST" || request.headers.get("origin") !== origin ||
      request.headers.get("content-type") !== "application/x-www-form-urlencoded" ||
      Number(request.headers.get("content-length") || Infinity) > 512)
    return new NextResponse(null, { status: 403, headers });
  const value = new URLSearchParams(await request.text()).get("password") ?? "";
  if (!timingSafeEqual(mac(`check:${value}`), mac(`check:${password}`))) return promptForPassword(true);
  const expires = now + lifetime;
  const response = NextResponse.redirect(`${origin}${path}${request.nextUrl.search}`, { status: 303, headers });
  response.cookies.set(cookie, `${expires}.${mac(`access:${expires}`).toString("hex")}`, {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: lifetime,
  });
  return response;
}
