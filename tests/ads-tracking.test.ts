import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { State } from "../src/lib/storage";
import type { Staff } from "../src/lib/schema";

const run = vi.hoisted(() => (process.env.MATBA3TY_TEST_RUN = `9${Date.now()}${process.pid}`));
const fixture = vi.hoisted(() => ({ state: {} as State }));
vi.mock("../src/lib/storage", async load => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => true,
  readState: async () => structuredClone(fixture.state),
  mutate: async (operation: (state: State) => unknown) => {
    const next = structuredClone(fixture.state), result = operation(next);
    fixture.state = next;
    return result;
  },
}));
import { site } from "../src/lib/discoverability";
import { isOrderPress } from "../src/lib/record-whatsapp";
import { stagingFixtures } from "../src/lib/staging-fixtures";
import { campaignLink, campaignProblem, cleanCampaign, sourceOf } from "../src/lib/tracking/campaigns";
import { clicksFrom } from "../src/lib/tracking/clicks";
import { agreedKinds, answerFrom, mayTrack } from "../src/lib/tracking/consent";
import { safeTerm, shownValue, type SentEvent } from "../src/lib/tracking/events";
import { platforms } from "../src/lib/tracking/platforms";
import { lock, secretsKey, unlock } from "../src/lib/tracking/secrets";
import { buildRequest, egyptianPhone, hashedPhone, sendOut, type Outgoing } from "../src/lib/tracking/senders";
import { forgetVisitor, reportEvent, reportLead, reportSale, rowsFor, saleId, saleReached, sendWaiting, visitorOf } from "../src/lib/tracking/server";
import { campaignTable, removeSecret, retryEvent, saveSecret, saveTracking, settingsVersion, testPlatform, trackingAdmin } from "../src/lib/tracking/admin";
import { cleanId, defaultTracking, publicTracking, readTracking, trackingSchema, verificationToken, type TrackingSettings } from "../src/lib/tracking/settings";
import { TablesMissing, trackingStore } from "../src/lib/tracking/store";
import { siteVerification } from "../src/components/root-document";
import { shopBackup } from "../src/lib/backup";

const file = `.data/tracking-${run}.json`;
const META = "1234567890123456", TIKTOK = "ABCDEFGHIJ1234567890", token = "EAAfictionalTokenThatIsVeryLong0123456789abcdefWXYZ";
const owner: Staff = { id: randomUUID(), role: "owner", active: true, name: "Fictional owner", permissions: [] };
const on = (change: (settings: TrackingSettings) => void = () => undefined) => {
  const settings = defaultTracking();
  settings.platforms.meta = { enabled: true, ids: [META] };
  settings.platforms.tiktok = { enabled: true, ids: [TIKTOK] };
  settings.platforms.ga4 = { enabled: true, ids: ["G-ABC1234567"] };
  change(settings);
  return settings;
};
const agreed = (more = "") => new Headers({ cookie: `mt_consent=yes; _fbp=fb.1.1700000000000.123456789; _ga=GA1.1.111.222${more}`, "user-agent": "Fictional phone", "x-forwarded-for": "203.0.113.7, 10.0.0.1" });
const hint = (more: object = {}) => ({ eventId: randomUUID(), page: "https://www.matba3ty.store/cart?token=private", clicks: { fbclid: "IwAR-fictional-click", at: 1_700_000_000_000 }, ...more });
let calls: { url: string; body: string; headers: Headers }[] = [];
let answer: () => Response | Promise<Response> = () => Response.json({ code: 0 });

beforeEach(async () => {
  vi.stubEnv("TRACKING_SECRETS_KEY", randomBytes(32).toString("base64"));
  fixture.state = stagingFixtures(owner).state;
  fixture.state.tracking = on();
  calls = [];
  answer = () => Response.json({ code: 0 });
  // No test here may reach a real platform.
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: String(init.body), headers: new Headers(init.headers) });
    return answer();
  });
  rmSync(file, { force: true });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
afterAll(() => { rmSync(file, { force: true }); delete process.env.MATBA3TY_TEST_RUN; });

describe("settings", () => {
  test("only a number in the platform's own shape is accepted, so nothing pasted reaches a script address", () => {
    for (const [id, good] of [["meta", META], ["ga4", "G-ABC1234567"], ["google_ads", "AW-123456789"], ["gtm", "GTM-ABC1234"], ["tiktok", TIKTOK], ["snapchat", "0a1b2c3d-1111-2222-3333-444455556666"], ["clarity", "abcd123456"]] as const) {
      expect(trackingSchema.safeParse({ platforms: { [id]: { enabled: true, ids: [good] } } }).success, id).toBe(true);
      for (const bad of ["", `${good}');alert(1)//`, `${good}\n`, "<script>", `../${good}`])
        expect(trackingSchema.safeParse({ platforms: { [id]: { enabled: true, ids: [bad] } } }).success, `${id} ${bad}`).toBe(false);
    }
  });
  test("a visitor's browser receives only what is switched on, and never GTM beside a direct link", () => {
    const settings = on((s) => { s.platforms.gtm = { enabled: true, ids: ["GTM-ABC1234"] }; s.testCodes.meta = "TEST123"; s.verify.google = "private-to-dashboard"; });
    expect(Object.keys(publicTracking(settings).platforms)).toEqual(["meta", "ga4", "tiktok"]);
    expect(Object.keys(publicTracking({ ...settings, route: "gtm" }).platforms)).toEqual(["gtm"]);
    expect(publicTracking({ ...settings, consent: { ...settings.consent, mode: "off" } }).platforms).toEqual({});
    expect(JSON.stringify(publicTracking(settings))).not.toMatch(/TEST123|private-to-dashboard/);
  });
  test("settings from an unknown version switch measuring off instead of guessing", () => {
    expect(readTracking({ consent: { mode: "everything" } }).consent.mode).toBe("off");
    expect(readTracking(undefined).consent.mode).toBe("ask");
  });
  test("a domain code is taken out of a pasted tag, and nothing else is", () => {
    const tag = '<meta name="facebook-domain-verification" content="abc123def456" />';
    expect(verificationToken("meta", tag)).toBe("abc123def456");
    expect(verificationToken("google", "google-site-verification=AbC_123-xyz")).toBe("AbC_123-xyz");
    expect(verificationToken("google", "AbC_123-xyz")).toBe("AbC_123-xyz");
    expect(verificationToken("bing", "0123456789ABCDEF")).toBe("0123456789ABCDEF");
    expect(verificationToken("bing", "")).toBe("");
    // Another site's tag, a file name and a domain are not this site's code.
    for (const wrong of [tag, "google1234567890.html", "matba3ty.store", "facebook-domain-verification=abc123def456", '<meta content="x"><script>alert(1)</script>', 'abc" onload="x'])
      expect(verificationToken("google", wrong), wrong).toBeNull();
  });
  test("the page shows the dashboard's domain codes first, then the hosting ones", () => {
    vi.stubEnv("NEXT_PUBLIC_GSC_VERIFICATION", "from-hosting");
    vi.stubEnv("NEXT_PUBLIC_BING_VERIFICATION", "bing-hosting");
    expect(siteVerification()).toEqual({ google: "from-hosting", other: { "msvalidate.01": "bing-hosting" } });
    expect(siteVerification({ verify: { google: "from-dashboard", meta: "fb-code-1" } })).toEqual({ google: "from-dashboard", other: { "msvalidate.01": "bing-hosting", "facebook-domain-verification": "fb-code-1" } });
  });
});

describe("consent and personal details", () => {
  test("nothing is measured without a yes, whatever the mode says", () => {
    expect(mayTrack("ask", "")).toBe(false);
    expect(mayTrack("ask", "mt_consent=no")).toBe(false);
    expect(mayTrack("ask", "a=1; mt_consent=yes")).toBe(true);
    expect(mayTrack("always", "")).toBe(true);
    expect(mayTrack("always", "mt_consent=no")).toBe(false);
    expect(mayTrack("off", "mt_consent=yes")).toBe(false);
    expect(mayTrack("always", "mt_notrack=1; mt_consent=yes")).toBe(false);
    expect(answerFrom("xmt_consent=yes")).toBeUndefined();
  });
  test("one kind can be agreed to without the other", () => {
    expect(agreedKinds("ask", "mt_consent=visits")).toEqual(["visits"]);
    expect(agreedKinds("always", "mt_consent=ads")).toEqual(["ads"]);
    expect(agreedKinds("ask", "mt_consent=yes")).toEqual(["visits", "ads"]);
    expect(agreedKinds("always", "")).toEqual(["visits", "ads"]);
    for (const cookies of ["", "mt_consent=no", "mt_consent=anything", "mt_consent=ads; mt_notrack=1"]) expect(agreedKinds("ask", cookies)).toEqual([]);
  });
  test("a search for a phone, an email or an order code is not passed on", () => {
    for (const text of ["01012345678", "٠١٠١٢٣٤٥٦٧٨", "010 1234 5678", "me@example.com", "MT-ABC123", ""]) expect(safeTerm(text), text).toBeUndefined();
    for (const text of ["كروت شخصية", "a5 flyers", "كارت 9x5"]) expect(safeTerm(text), text).toBe(text);
  });
  test("an ad number is read only in a safe shape", () => {
    expect(clicksFrom("?fbclid=IwAR0abc_DEF-123&gclid=<script>&x=1", 5)).toEqual({ fbclid: "IwAR0abc_DEF-123", at: 5 });
    expect(clicksFrom("?fbclid=short")).toBeNull();
    expect(clicksFrom(`?gclid=${"a".repeat(501)}`)).toBeNull();
  });
  test("one Egyptian phone has one hash, however it was typed", () => {
    for (const text of ["01012345678", "+20 101 234 5678", "00201012345678", "1012345678", "٠١٠١٢٣٤٥٦٧٨"]) expect(egyptianPhone(text), text).toBe("201012345678");
    for (const text of ["", "0223456789", "123", "+966501234567"]) expect(egyptianPhone(text), text).toBeUndefined();
    // Worked out with a separate SHA-256 tool.
    expect(hashedPhone("01012345678")).toBe("b12a7c358b87131b5cef5a3e69a5d474532a78e4a3183971b2c70f67c8bb3c8f");
    expect(hashedPhone("01012345678", true)).toBe("0895f44c7a43ae484d10b8509021516091079927afc18baa37fad1a70f35c01d");
  });
  test("the page address given to a platform has no query, and odd cookies are left out", () => {
    const visitor = visitorOf(new Headers({ cookie: "_fbp=<script>; _ttp=ok_value-123; _ga_ABC1234567=GS2.1.s1700000001$o1", "x-forwarded-for": "not an address" }), hint(), "G-ABC1234567");
    expect(visitor).toMatchObject({ page: `${site.origin}/cart`, ttp: "ok_value-123", ga: { session: "1700000001" } });
    expect(visitor).not.toHaveProperty("fbp");
    expect(visitor).not.toHaveProperty("ip");
    // The address is the shop's own, and an order's page is never one.
    expect(visitorOf(new Headers(), { page: "https://elsewhere.example/products/a" }).page).toBe(`${site.origin}/products/a`);
    for (const page of ["https://www.matba3ty.store/track/MT-1", "https://www.matba3ty.store/admin", "nonsense"]) expect(visitorOf(new Headers(), { page })).not.toHaveProperty("page");
  });
  test("an order with a price still to confirm is a lead, and a question about a product is not", () => {
    expect(isOrderPress({ origin: "product", productId: "banner", choices: "المقاس: 2×1" })).toBe(true);
    expect(isOrderPress({ origin: "product", productId: "banner" })).toBe(false);
    expect(isOrderPress({ origin: "product", productId: "banner", choices: "x", orderRef: "MT-1" })).toBe(false);
    expect(isOrderPress({ origin: "floating", productId: "banner" })).toBe(false);
  });
});

describe("what each platform is told", () => {
  const event = (name: SentEvent["name"], data: SentEvent["data"] = {}): SentEvent => ({ name, id: "event-number-1", data: { items: [{ id: "business-cards", name: "كروت" }], value: 350, ...data } });
  const mapped = (id: keyof typeof platforms, name: SentEvent["name"], data?: SentEvent["data"]) => platforms[id].mapEvent(event(name, data), { sendPreliminary: false, labels: { lead: "AbCdEf123" } })?.name ?? null;
  test("the event names are the ones in the platforms' documents", () => {
    const names = (["page_view", "view_list", "view_product", "customize", "search", "add_to_cart", "begin_checkout", "lead", "contact", "quote_request", "purchase", "refund"] as const);
    expect(names.map((name) => mapped("meta", name))).toEqual(["PageView", null, "ViewContent", "CustomizeProduct", "Search", "AddToCart", "InitiateCheckout", "Lead", "Contact", "Lead", "Purchase", null]);
    expect(names.map((name) => mapped("ga4", name))).toEqual([null, "view_item_list", "view_item", "select_item_options", "search", "add_to_cart", "begin_checkout", "generate_lead", "contact", "generate_lead", "purchase", "refund"]);
    expect(names.map((name) => mapped("tiktok", name))).toEqual(["Pageview", null, "ViewContent", "CustomizeProduct", "Search", "AddToCart", "InitiateCheckout", "Lead", "Contact", "Lead", "Purchase", null]);
    expect(names.filter((name) => mapped("google_ads", name))).toEqual(["lead"]);
  });
  test("an unapproved price goes to an ad platform without its value, unless the owner chose otherwise", () => {
    expect(shownValue({ value: 350, preliminary: true }, false)).toBeUndefined();
    expect(shownValue({ value: 350, preliminary: true }, true)).toBe(350);
    const options = { sendPreliminary: false };
    expect(platforms.meta.mapEvent(event("lead", { preliminary: true }), options)?.data).not.toHaveProperty("value");
    expect(platforms.meta.mapEvent(event("lead"), options)?.data).toMatchObject({ value: 350, currency: "EGP", content_ids: ["business-cards"] });
    expect(platforms.ga4.mapEvent(event("lead", { preliminary: true }), options)?.data).toMatchObject({ value: 350, currency: "EGP", price_status: "preliminary" });
  });
  const out = (change: Partial<Outgoing> = {}): Outgoing => ({ event: event("lead"), at: 1_800_000_000, sendPreliminary: false, phone: "plainhash plushash",
    visitor: { ip: "203.0.113.7", agent: "Phone", page: "https://www.matba3ty.store/cart", clicks: { fbclid: "IwAR-1234567", ttclid: "tt-1234567", at: 1_700_000_000_000 }, ga: { client: "1.2", session: "33" } }, ...change });
  test("each server request has the shape its platform asks for, with one event number", () => {
    const meta = buildRequest("meta", META, token, out())!, tiktok = buildRequest("tiktok", TIKTOK, token, out())!, ga = buildRequest("ga4", "G-ABC1234567", token, out())!, snap = buildRequest("snapchat", "pixel", token, out())!;
    expect(meta.url).toBe(`https://graph.facebook.com/v27.0/${META}/events`);
    expect(meta.body).toMatchObject({ access_token: token, data: [{ event_name: "Lead", event_id: "event-number-1", event_time: 1_800_000_000, action_source: "website",
      user_data: { ph: ["plainhash"], client_ip_address: "203.0.113.7", fbc: "fb.1.1700000000000.IwAR-1234567" }, custom_data: { value: 350, currency: "EGP" } }] });
    expect(tiktok.headers).toEqual({ "Access-Token": token });
    expect(tiktok.body).toMatchObject({ event_source: "web", event_source_id: TIKTOK, data: [{ event: "Lead", event_id: "event-number-1", user: { phone: "plushash", ttclid: "tt-1234567" } }] });
    expect(JSON.stringify(tiktok.body)).not.toContain(token);
    expect(ga.body).toMatchObject({ client_id: "1.2", events: [{ name: "generate_lead", params: { session_id: "33" } }] });
    expect(snap.body).toMatchObject({ data: [{ event_time: 1_800_000_000_000, event_id: "event-number-1" }] });
    expect(buildRequest("ga4", "G-ABC1234567", token, out({ visitor: {} }))).toBeNull();
  });
  test("a platform's refusal is told in plain words and never repeats the token", async () => {
    answer = () => Response.json({ error: { code: 100, message: `Bad thing with ${token} inside` } }, { status: 400 });
    const reply = await sendOut("meta", { url: "https://graph.facebook.com/x", body: {} }, token);
    expect(reply).toMatchObject({ ok: false, retry: false });
    expect(JSON.stringify(reply)).not.toContain(token);
    answer = () => { throw new Error(`failed https://x?access_token=${token}`); };
    const lost = await sendOut("meta", { url: "https://graph.facebook.com/x", body: {} }, token);
    expect(lost).toMatchObject({ ok: false, retry: true });
    expect(JSON.stringify(lost)).not.toContain(token);
    answer = () => Response.json({ code: 40105, message: "expired" });
    expect(await sendOut("tiktok", { url: "https://business-api.tiktok.com/x", body: {} }, token)).toMatchObject({ ok: false, retry: false, reason: expect.stringContaining("توكن جديد") });
  });
});

describe("tokens", () => {
  test("a locked token opens only with its key, its platform and its account", () => {
    const key = randomBytes(32), locked = lock(token, `meta:${META}`, key);
    expect(locked).not.toContain(token);
    expect(unlock(locked, `meta:${META}`, key)).toBe(token);
    expect(unlock(locked, "meta:9999999999", key)).toBeNull();
    expect(unlock(locked, `meta:${META}`, randomBytes(32))).toBeNull();
    expect(unlock(locked.slice(0, -4) + "AAAA", `meta:${META}`, key)).toBeNull();
    expect(lock(token, "a", key)).not.toBe(lock(token, "a", key));
    expect(secretsKey("short")).toBeNull();
    expect(secretsKey("ab".repeat(32))).toHaveLength(32);
  });
  test("a saved token appears in no answer, no activity line, no backup and no stored file", async () => {
    const saved = await saveSecret(owner, { platform: "meta", account: META, token });
    expect(saved).toMatchObject({ set: true, last4: "WXYZ" });
    await reportEvent(agreed(), { ...hint(), name: "add_to_cart", productId: fixture.state.config.products[0].id });
    expect(calls.filter((call) => call.body.includes(token))).toHaveLength(1);
    const page = await trackingAdmin(owner);
    expect(page.secrets).toMatchObject([{ platform: "meta", account: META, last4: "WXYZ", opens: true }]);
    for (const [where, text] of Object.entries({ page: JSON.stringify(page), state: JSON.stringify(fixture.state), backup: JSON.stringify(shopBackup(fixture.state)), file: readFileSync(file, "utf8"), visitors: JSON.stringify(publicTracking(readTracking(fixture.state.tracking))) })) {
      expect(text, where).not.toContain(token);
      expect(text, where).not.toContain(token.slice(0, 12));
    }
    expect(JSON.stringify(page)).not.toMatch(/"cipher"/);
    expect(fixture.state.audit.map((line) => line.action)).toContain("tracking.token.saved");
    expect(await removeSecret(owner, { platform: "meta", account: META })).toEqual({ set: false });
    expect(await trackingStore().secrets()).toEqual([]);
  });
  test("only the owner changes a token, and only a person with «marketing» opens the page", async () => {
    const helper: Staff = { ...owner, id: randomUUID(), role: "sales", permissions: ["marketing"] }, other: Staff = { ...helper, id: randomUUID(), permissions: ["orders"] };
    fixture.state.staff.push(helper, other);
    await expect(saveSecret(helper, { platform: "meta", account: META, token })).rejects.toMatchObject({ status: 403 });
    await expect(removeSecret(helper, { platform: "meta", account: META })).rejects.toMatchObject({ status: 403 });
    expect((await trackingAdmin(helper)).owner).toBe(false);
    await expect(trackingAdmin(other)).rejects.toMatchObject({ status: 403 });
    const version = settingsVersion(fixture.state);
    await expect(saveTracking(other, { settings: on(), version })).rejects.toMatchObject({ status: 403 });
    expect(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).secrets : []).toEqual([]);
  });
  test("a helper changes the everyday settings, and not GTM, the way of linking or the way of asking", async () => {
    const helper: Staff = { ...owner, id: randomUUID(), role: "sales", permissions: ["marketing"] };
    fixture.state.staff.push(helper);
    const save = (change: (settings: TrackingSettings) => void) => saveTracking(helper, { settings: on(change), version: settingsVersion(fixture.state) });
    await expect(save((s) => { s.route = "gtm"; })).rejects.toMatchObject({ status: 403 });
    await expect(save((s) => { s.platforms.gtm = { enabled: true, ids: ["GTM-ABC1234"] }; })).rejects.toMatchObject({ status: 403 });
    await expect(save((s) => { s.platforms.clarity = { enabled: true, ids: ["abcd123456"] }; })).rejects.toMatchObject({ status: 403 });
    await expect(save((s) => { s.consent.mode = "always"; })).rejects.toMatchObject({ status: 403 });
    expect(readTracking(fixture.state.tracking)).toEqual(on());
    expect((await save((s) => { s.saleMoment = "delivered"; })).settings.saleMoment).toBe("delivered");
    expect((await saveTracking(owner, { settings: on((s) => { s.route = "gtm"; }), version: settingsVersion(fixture.state) })).settings.route).toBe("gtm");
  });
  test("the activity log speaks of a token only once it is saved", async () => {
    const store = trackingStore(), save = vi.spyOn(store, "saveSecret").mockRejectedValue(new TablesMissing());
    await expect(saveSecret(owner, { platform: "meta", account: META, token })).rejects.toMatchObject({ status: 503 });
    save.mockRestore();
    expect(fixture.state.audit.some((line) => line.action === "tracking.token.saved")).toBe(false);
  });
  test("without its key a token is refused with an explanation, and saving settings still works", async () => {
    vi.stubEnv("TRACKING_SECRETS_KEY", "");
    await expect(saveSecret(owner, { platform: "meta", account: META, token })).rejects.toMatchObject({ status: 503 });
    expect((await trackingAdmin(owner)).keyReady).toBe(false);
    const saved = await saveTracking(owner, { settings: on((s) => { s.saleMoment = "delivered"; }), version: settingsVersion(fixture.state) });
    expect(saved.settings.saleMoment).toBe("delivered");
    expect(fixture.state.audit.at(-1) ?? fixture.state.audit[0]).toBeTruthy();
    await expect(saveTracking(owner, { settings: on(), version: "0".repeat(64) })).rejects.toMatchObject({ status: 409 });
  });
  test("a test event never goes out as a real one", async () => {
    await saveSecret(owner, { platform: "meta", account: META, token });
    expect(await testPlatform(owner, { platform: "meta", account: META }, agreed())).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
    fixture.state.tracking = on((s) => { s.testCodes.meta = "TEST4321"; });
    expect(await testPlatform(owner, { platform: "meta", account: META }, agreed())).toMatchObject({ ok: true });
    expect(JSON.parse(calls[0].body).test_event_code).toBe("TEST4321");
  });
  test("Meta's test event says who sent it, or Meta refuses it", async () => {
    await saveSecret(owner, { platform: "meta", account: META, token });
    fixture.state.tracking = on((s) => { s.testCodes.meta = "TEST4321"; });
    await testPlatform(owner, { platform: "meta", account: META }, agreed());
    expect(JSON.parse(calls[0].body).data[0].user_data).toEqual({ client_ip_address: "203.0.113.7", client_user_agent: "Fictional phone", fbp: "fb.1.1700000000000.123456789" });
  });
});

const log = async () => (await trackingStore().recent(100)).map(({ event, platform, channel, status }) => `${event} ${platform} ${channel} ${status}`).sort();
const lead = () => ({ id: "W-ABC123", origin: "cart", shownPrice: "350", customerPhone: "01012345678" });
const order = () => ({ productId: fixture.state.config.products[0].id });
async function keepTokens() {
  await saveSecret(owner, { platform: "meta", account: META, token });
  await saveSecret(owner, { platform: "tiktok", account: TIKTOK, token });
  await saveSecret(owner, { platform: "ga4", account: "G-ABC1234567", token });
}

describe("the server's copy", () => {
  beforeEach(keepTokens);
  test("without a yes nothing is sent, stored or remembered", async () => {
    for (const cookie of ["", "mt_consent=no", "mt_consent=yes; mt_notrack=1"]) await reportLead(new Headers({ cookie }), hint(), lead(), order());
    expect(calls).toHaveLength(0);
    expect(await log()).toEqual([]);
    expect(await trackingStore().attribution("W-ABC123")).toBeNull();
  });
  test("one press is one lead, with the browser's own event number, however often it is reported", async () => {
    const same = hint({ seen: { meta: "ready", tiktok: "blocked" } });
    await reportLead(agreed(), same, lead(), order());
    await reportLead(agreed(), same, lead(), order());
    expect(await log()).toEqual(["lead meta browser sent", "lead meta server sent", "lead tiktok browser failed", "lead tiktok server sent"]);
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.body).toContain(same.eventId);
      expect(call.body).not.toMatch(/01012345678|201012345678|token=private/);
    }
    const meta = JSON.parse(calls.find((call) => call.url.includes("facebook"))!.body);
    expect(meta.data[0].user_data.ph).toEqual([hashedPhone("01012345678")]);
  });
  test("someone who agreed to counting visits only is told to no ad platform, and leaves no ad number", async () => {
    await reportLead(new Headers({ cookie: agreed().get("cookie")!.replace("mt_consent=yes", "mt_consent=visits") }), hint({ seen: { meta: "ready", ga4: "ready" } }), lead(), order());
    expect(calls).toEqual([]);
    expect(await log()).toEqual(["lead ga4 browser sent"]);
    const visitor = (await trackingStore().attribution("W-ABC123"))?.details as { visitor: object };
    expect(visitor.visitor).toMatchObject({ only: "visits", ga: { client: "111.222" } });
    for (const name of ["clicks", "fbp", "fbc", "ttp", "scid"]) expect(visitor.visitor).not.toHaveProperty(name);
  });
  test("a question is a contact without a phone, and its ad is kept for the order the team may write from it", async () => {
    await reportLead(agreed(), hint(), { ...lead(), id: "W-QUESTION", origin: "floating" }, null);
    expect(new Set((await log()).map((line) => line.split(" ")[0]))).toEqual(new Set(["contact"]));
    expect(calls.map((call) => call.body).join()).not.toContain(hashedPhone("01012345678")!);
    expect((await trackingStore().attribution("W-QUESTION"))?.details).toMatchObject({ visitor: { clicks: { fbclid: "IwAR-fictional-click" } } });
  });
  test("an event about nothing the shop sells is not passed on", async () => {
    await reportEvent(agreed(), { ...hint(), name: "add_to_cart", productId: "made-up" });
    expect(calls).toHaveLength(0);
    expect(await log()).toEqual([]);
  });
  test("a real event never carries the test code", async () => {
    fixture.state.tracking = on((s) => { s.testCodes.meta = "TEST4321"; });
    await reportLead(agreed(), hint(), lead(), order());
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls)).not.toContain("TEST4321");
  });
  test("what waits is dropped when the owner closes the platform, and says so", async () => {
    answer = () => Response.json({}, { status: 503 });
    await reportLead(agreed(), hint(), lead(), order());
    const meta = (await trackingStore().recent(10)).find((row) => row.platform === "meta")!;
    await trackingStore().finish(meta.id, { next_at: new Date(0).toISOString() });
    const closed = on((s) => { s.platforms.meta.enabled = false; });
    fixture.state.tracking = closed;
    calls = [];
    await sendWaiting(closed);
    expect(calls.filter((call) => call.url.includes("facebook"))).toHaveLength(0);
    expect(await trackingStore().one(meta.id)).toMatchObject({ status: "skipped", payload: null });
  });
  test("taking the yes back removes the ad number and whatever still waits", async () => {
    answer = () => Response.json({}, { status: 503 });
    const mine = hint(), other = hint();
    await reportLead(agreed(), mine, lead(), order());
    await reportLead(agreed(), other, { ...lead(), id: "W-OTHERS" }, order());
    await forgetVisitor([mine.eventId]);
    expect(await trackingStore().attribution("W-ABC123")).toBeNull();
    expect(await trackingStore().attribution("W-OTHERS")).not.toBeNull();
    for (const row of await trackingStore().recent(20)) {
      const { payload, status } = (await trackingStore().one(row.id))!;
      if (row.event_id === mine.eventId) expect({ payload, status }).toEqual({ payload: null, status: "skipped" });
      else expect(payload).not.toBeNull();
    }
  });
  test("taking the yes back while an event is on its way does not let it wait again", async () => {
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    answer = async () => { await held; return Response.json({}, { status: 503 }); };
    const mine = hint(), store = trackingStore();
    const sending = reportLead(agreed(), mine, lead(), order());
    await vi.waitFor(async () => expect((await store.recent(5)).some((row) => row.status === "sending")).toBe(true));
    await forgetVisitor([mine.eventId]);
    release();
    await sending;
    for (const row of await store.recent(5)) expect(await store.one(row.id)).toMatchObject({ status: "skipped", payload: null });
  });
  test("personal details of an unsent event last a week, and events a month", async () => {
    answer = () => Response.json({ error: { code: 190 } }, { status: 401 });
    await reportLead(agreed(), hint(), lead(), order());
    const store = trackingStore(), { id } = (await store.recent(1))[0], after = (days: number) => new Date(Date.now() + days * 86_400_000);
    await store.clean(after(6));
    expect((await store.one(id))!.payload).not.toBeNull();
    await store.clean(after(8));
    expect((await store.one(id))!.payload).toBeNull();
    await expect(retryEvent(owner, { id })).rejects.toMatchObject({ status: 409 });
    await store.clean(after(31));
    expect(await store.recent(10)).toEqual([]);
  });
  test("an event the owner switched off goes nowhere", async () => {
    const settings = on((s) => { s.events.lead = false; });
    expect(rowsFor(settings, new Set([`meta:${META}`]), { event: { name: "lead", id: "x".repeat(10), data: {} }, at: 1, visitor: {}, sendPreliminary: false })).toEqual([]);
  });
  test("a platform that is down is tried again, and gives up with a reason the owner can retry", async () => {
    answer = () => Response.json({}, { status: 503 });
    await reportLead(agreed(), hint(), lead(), order());
    const rows = await trackingStore().recent(10), meta = rows.find((row) => row.platform === "meta")!;
    expect(meta).toMatchObject({ status: "queued", attempts: 2 });
    expect(new Date(meta.next_at).getTime()).toBeGreaterThan(Date.now());
    answer = () => Response.json({ error: { code: 190 } }, { status: 401 });
    await trackingStore().finish(meta.id, { next_at: new Date(0).toISOString() });
    await reportEvent(agreed(), { ...hint(), name: "add_to_cart", productId: order().productId });
    expect((await trackingStore().one(meta.id))).toMatchObject({ status: "failed", reason: expect.stringContaining("توكن") });
    answer = () => Response.json({ code: 0 });
    expect(await retryEvent(owner, { id: meta.id })).toMatchObject({ status: "sent" });
    expect((await trackingStore().one(meta.id))!.payload).toBeNull();
    await expect(retryEvent(owner, { id: meta.id })).rejects.toMatchObject({ status: 409 });
  });
});

describe("a sale", () => {
  beforeEach(keepTokens);
  const theOrder = () => fixture.state.orders[0];
  const prepare = async (status: State["orders"][number]["status"], cookie = agreed().get("cookie")!) => {
    const made = theOrder();
    Object.assign(made, { status, history: [], salesAgent: undefined, leadId: "W-ABC123" });
    fixture.state.whatsappLeads = [{ id: "W-ABC123", orderNumber: made.number, origin: "cart", createdAt: new Date().toISOString() } as never];
    await reportLead(new Headers({ cookie }), hint(), lead(), order());
    calls = [];
  };
  const names = () => calls.map((call) => call.url.includes("facebook") ? JSON.parse(call.body).data[0].event_name : call.url.includes("google") ? JSON.parse(call.body).events[0].name : JSON.parse(call.body).data[0].event).sort();
  test("is reported once, at the owner's moment, with the order's own total", async () => {
    await prepare("new");
    await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(0);
    theOrder().status = "confirmed" as never;
    await reportSale({ id: theOrder().id });
    expect(names()).toEqual(["Purchase", "Purchase", "purchase"]);
    const sent = JSON.parse(calls.find((call) => call.url.includes("facebook"))!.body).data[0];
    expect(sent).toMatchObject({ event_id: saleId(theOrder().number, "purchase"), custom_data: { value: Number(theOrder().total), currency: "EGP" }, user_data: { fbp: "fb.1.1700000000000.123456789" } });
    expect(JSON.stringify(calls)).not.toContain(theOrder().number);
    // A refresh, a bounce back and forward, and two at once.
    theOrder().status = "new"; await reportSale({ id: theOrder().id });
    theOrder().status = "production"; await Promise.all([reportSale({ id: theOrder().id }), reportSale({ number: theOrder().number })]);
    theOrder().status = "delivered"; await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(3);
  });
  test("reaches only the kind of platform the visitor agreed to, weeks later too", async () => {
    await prepare("production", agreed().get("cookie")!.replace("mt_consent=yes", "mt_consent=visits"));
    await reportSale({ id: theOrder().id });
    expect(names()).toEqual(["purchase"]);
    expect(JSON.parse(calls[0].body).consent).toEqual({ ad_user_data: "DENIED", ad_personalization: "DENIED" });
  });
  test("follows the later moment when the owner picked delivery", async () => {
    fixture.state.tracking = on((s) => { s.saleMoment = "delivered"; });
    await prepare("production");
    await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(0);
    theOrder().status = "delivered";
    await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(3);
    const at = (status: string, history: string[] = []) => ({ status, history: history.map((item) => ({ status: item })), salesAgent: undefined }) as never;
    expect(saleReached(at("shipped"), "production")).toBe(true);
    expect(saleReached(at("cancelled", ["new"]), "confirmed")).toBe(false);
  });
  test("cancelled afterwards is one refund, and cancelled before is nothing", async () => {
    await prepare("cancelled");
    await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(0);
    theOrder().status = "production"; await reportSale({ id: theOrder().id });
    calls = [];
    theOrder().status = "cancelled";
    await reportSale({ id: theOrder().id }); await reportSale({ id: theOrder().id });
    expect(names()).toEqual(["refund"]);
  });
  test("stays one sale when the order moves again months later, and its refund is found among any number of events", async () => {
    await prepare("approved");
    await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(3);
    await trackingStore().clean(new Date(Date.now() + 60 * 86_400_000));
    theOrder().status = "delivered"; await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(3);
    await trackingStore().add(Array.from({ length: 1001 }, (_, at) => ({ event_id: `busy-day-${at}`, event: "lead", platform: "meta", account: "", channel: "browser" as const, status: "sent" as const })));
    calls = [];
    theOrder().status = "cancelled"; await reportSale({ id: theOrder().id });
    expect(names()).toEqual(["refund"]);
  });
  test("written from a WhatsApp question still reaches the ad that brought it", async () => {
    Object.assign(theOrder(), { status: "production", history: [], leadId: "W-QUESTION" });
    fixture.state.whatsappLeads = [{ id: "W-QUESTION", orderNumber: theOrder().number, origin: "floating", createdAt: new Date().toISOString() } as never];
    await reportLead(agreed(), hint(), { ...lead(), id: "W-QUESTION", origin: "floating" }, null);
    calls = [];
    await reportSale({ id: theOrder().id });
    expect(names()).toEqual(["Purchase", "Purchase", "purchase"]);
  });
  test("from someone who did not agree, or who never visited, is written down as skipped and sent nowhere", async () => {
    Object.assign(theOrder(), { status: "production", leadId: undefined });
    fixture.state.whatsappLeads = [];
    await reportSale({ id: theOrder().id });
    expect(calls).toHaveLength(0);
    expect((await log()).every((line) => line.endsWith("skipped"))).toBe(true);
  });
});

describe("campaigns", () => {
  test("a link keeps the product and a name the shop can read back", () => {
    const link = campaignLink("https://www.matba3ty.store/products/business-cards", { source: "facebook", kind: "paid", campaign: cleanCampaign("Ramadan Cards 2027!") });
    expect(link).toBe("https://www.matba3ty.store/products/business-cards?utm_source=facebook&utm_medium=paid&utm_campaign=ramadan-cards-2027");
    expect(sourceOf({ source: "utm_source=facebook · utm_medium=paid · utm_campaign=ramadan-cards-2027" })).toBe("فيسبوك · إعلان مدفوع · ramadan-cards-2027");
    expect(sourceOf({ referrer: "https://www.google.com" })).toBe("google.com");
    expect(sourceOf({})).toBe("من غير مصدر معروف");
    expect(campaignProblem("")).toBeTruthy();
    expect(campaignProblem("ramadancards2027")).toBeTruthy();
    expect(campaignProblem("ramadan-cards")).toBeUndefined();
  });
  test("the table counts requests, orders and sales apart, and leaves a cancelled order out", () => {
    const [first, second] = fixture.state.orders;
    Object.assign(first, { status: "production", history: [], total: "500" });
    Object.assign(second, { status: "cancelled", history: [], total: "900" });
    const made = (orderNumber?: string) => ({ id: randomUUID(), origin: "cart", source: "utm_source=tiktok", orderNumber }) as never;
    fixture.state.quotations = [];
    fixture.state.whatsappLeads = [made(first.number), made(second.number), made()];
    expect(campaignTable(fixture.state, "confirmed")).toEqual([{ source: "تيك توك", leads: 3, orders: 1, sales: "500" }]);
    // The quote form is a request too, once, under the source it wrote down.
    const form = (number: string, notes: string) => ({ number, items: [{ notes }] }) as never;
    fixture.state.quotations = [form("Q-0123456789AB", "كروت\nالمصدر: tiktok/paid/ramadan"), form("Q-ABCDEF012345", "")];
    fixture.state.whatsappLeads.push({ ...made() as object, quoteNumber: "Q-ABCDEF012345" } as never);
    first.sourceQuote = { number: "Q-0123456789AB", version: 1 };
    expect(campaignTable(fixture.state, "confirmed")).toEqual([
      { source: "تيك توك", leads: 4, orders: 1, sales: "500" }, { source: "تيك توك · إعلان مدفوع · ramadan", leads: 1, orders: 1, sales: "500" }]);
  });
});

test("the database file runs twice and keeps the public out", async () => {
  const sql = readFileSync("supabase/by-hand/202612290001_tracking.sql", "utf8"), base = new PGlite();
  try {
    await base.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    await base.exec(sql); await base.exec(sql);
    await base.exec("set role service_role");
    const add = () => base.query("insert into tracking_events (event_id, event, platform, channel, status) values ('fictional-1', 'Lead', 'meta', 'server', 'queued') on conflict do nothing returning id");
    expect((await add()).rows).toHaveLength(1);
    expect((await add()).rows).toHaveLength(0);
    for (const table of ["tracking_secrets", "tracking_events", "lead_attribution"]) for (const role of ["anon", "authenticated"]) {
      await base.exec(`reset role; set role ${role}`);
      await expect(base.query(`select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
  } finally { await base.close(); }
}, 30_000);

test("a pasted number loses the hidden marks of an Arabic page", () => {
  expect(cleanId("meta", "\u200e1217795560799087\u200f")).toBe("1217795560799087");
  expect(cleanId("meta", "\u2068 1217 7955 6079 9087 \u2069\ufeff")).toBe("1217795560799087");
  expect(cleanId("meta", "١٢١٧٧٩٥٥٦٠٧٩٩٠٨٧")).toBe("1217795560799087");
  expect(cleanId("ga4", "\u200fg-abc1234567")).toBe("G-ABC1234567");
});

test("the first wording of the cookie line is replaced, and the owner's own words stay", () => {
  const text = (stored: string) => readTracking({ consent: { text: stored } }).consent.text;
  expect(text("بنستخدم أدوات قياس عشان نعرف الإعلانات بتجيب نتيجة ولا لأ. توافق؟")).toBe(defaultTracking().consent.text);
  expect(defaultTracking().consent.text).toContain("كوكيز");
  expect(text("كلام كتبه صاحب المطبعة بنفسه")).toBe("كلام كتبه صاحب المطبعة بنفسه");
});
