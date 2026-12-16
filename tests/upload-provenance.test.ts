import { afterEach, expect, test, vi } from "vitest";
import type { Upload } from "../src/lib/storage";

const fixture = vi.hoisted(() => ({
  uploads: [] as Upload[], audit: [],
  upload: vi.fn(async (location: string, bytes: Buffer) => ({ error: location && bytes.length ? null : "invalid fixture" })),
}));
vi.mock("../src/lib/storage", async load => ({
  ...await load<typeof import("../src/lib/storage")>(),
  isDemo: () => false,
  supabase: () => ({ storage: { from: () => ({ upload: fixture.upload }) } }),
  mutate: async (operation: (state: unknown) => unknown) => operation(fixture),
}));
import { storeUpload } from "../src/lib/uploads";

afterEach(() => { vi.unstubAllEnvs(); fixture.uploads = []; fixture.audit = []; vi.clearAllMocks(); });

test.each([false, true])("upload provenance is server-owned in public mode %s and bytes remain unchanged", async publicMode => {
  vi.stubEnv("NEXT_PUBLIC_MATBA3TY_PRELAUNCH", String(publicMode));
  const bytes = "%PDF-1.4\n% Fictional content only\n%%EOF\n";
  const result = await storeUpload(new File([bytes], "fictional-proof.pdf"), "proof", "fictional-owner-digest");
  expect(fixture.uploads).toHaveLength(1);
  expect(fixture.uploads[0].prelaunch).toBe(publicMode ? true : undefined);
  expect(fixture.uploads[0].sessionHash).toBe("fictional-owner-digest");
  expect(fixture.upload.mock.calls[0][1]).toEqual(Buffer.from(bytes));
  expect(Object.keys(result).sort()).toEqual(["id", "name", "size"]);
  expect(fixture.uploads[0].id).toBe(result.id);
});
