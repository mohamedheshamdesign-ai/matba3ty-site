import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { initialize } from "../src/lib/setup";
it("creates one chosen owner, keeps credentials out of shop data and closes the catalog", async () => {
  let row:
    | {
        value: {
          staff: { username: string }[];
          config: { settings: { pricesVerified: boolean } };
        };
      }
    | undefined;
  const fake = vi.fn(
    async (url: string | URL | Request, options?: RequestInit) => {
      if (String(url).includes("/auth/v1/admin/users"))
        return Response.json({
          id: randomUUID(),
          email: "fake@example.invalid",
          aud: "authenticated",
          app_metadata: {},
          user_metadata: {},
        });
      if (options?.method === "POST") {
        row = JSON.parse(String(options.body));
        return new Response(null, { status: 201 });
      }
      return Response.json(row ? [{ id: 1 }] : []);
    },
  );
  const client = createClient("https://fake.example.invalid", randomUUID(), {
    global: { fetch: fake },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const input = {
    username: "Test-owner",
    email: "fake@example.invalid",
    password: randomUUID(),
  };
  await initialize(client, input);
  expect(row?.value.staff[0].username).toBe("test-owner");
  expect(JSON.stringify(row)).not.toContain(input.password);
  expect(row?.value.config.settings.pricesVerified).toBe(false);
  await expect(initialize(client, input)).rejects.toThrow(
    /already initialized/,
  );
  expect(
    fake.mock.calls.filter(([url]) =>
      String(url).includes("/auth/v1/admin/users"),
    ),
  ).toHaveLength(1);
});
