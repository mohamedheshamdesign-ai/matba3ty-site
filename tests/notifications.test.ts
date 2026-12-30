import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { notificationChannels, notifyOwner, testNotifications } from "../src/lib/notifications";

const variables = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "RESEND_API_KEY", "NOTIFY_EMAIL"];
beforeEach(() => { for (const name of variables) vi.stubEnv(name, ""); vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("notices to the owner", () => {
  it("documents every variable a channel needs", () => {
    const example = readFileSync(".env.example", "utf8");
    for (const name of variables) expect(example).toMatch(new RegExp(`^${name}=$`, "m"));
  });
  it("says which channel works and what is missing, and never a value", () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "fictional-token");
    const state = notificationChannels();
    expect(state).toMatchObject([{ id: "telegram", ready: false, missing: ["TELEGRAM_CHAT_ID"] }, { id: "email", ready: false }]);
    expect(JSON.stringify(state)).not.toContain("fictional-token");
  });
  it("sends nothing while nothing is set up", async () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    await notifyOwner("order.created", "MT-TEST");
    expect(await testNotifications()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
  it("tells the owner in plain words why the test did not arrive", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "fictional-token"); vi.stubEnv("TELEGRAM_CHAT_ID", "1");
    vi.stubEnv("RESEND_API_KEY", "fictional-key"); vi.stubEnv("NOTIFY_EMAIL", "owner@example.invalid");
    vi.stubGlobal("fetch", async (url: string) => new Response(null, { status: url.includes("telegram") ? 403 : 200 }));
    const answers = await testNotifications();
    expect(answers).toMatchObject([{ id: "telegram", ok: false, problem: expect.stringContaining("Start") }, { id: "email", ok: true }]);
    expect(JSON.stringify(answers)).not.toMatch(/fictional|example\.invalid/);
  });
});
