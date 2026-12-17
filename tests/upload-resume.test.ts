import { afterEach, expect, it, vi } from "vitest";
import { uploadFile } from "../src/lib/client";

afterEach(() => vi.unstubAllGlobals());

const file = new File(["%PDF-1.7 fictional example"], "example.pdf");

function setup(marker: string) {
  const storage = {
    getItem: vi.fn(() => marker),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };
  const send = vi.fn<typeof fetch>();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("fetch", send);
  return { storage, send };
}

it("stops after one full restart on repeated assembly conflicts", async () => {
  const { send } = setup(JSON.stringify({ id: "11111111-1111-4111-8111-111111111111", next: 1 }));
  send.mockImplementation(async (_, options) => {
    const form = options?.body as FormData;
    return form.has("file")
      ? Response.json({ next: 1 })
      : Response.json({ error: "Missing part" }, { status: 409 });
  });
  await expect(uploadFile(file, "design", vi.fn())).rejects.toThrow(
    "Missing part",
  );
  expect(send).toHaveBeenCalledTimes(3);
  const attempts = send.mock.calls.map(([, options]) => (options?.body as FormData).get("attemptId"));
  expect(new Set(attempts).size).toBe(1);
});

it("keeps progress and stops when a final response is lost", async () => {
  const { storage, send } = setup("1");
  send.mockRejectedValue(new Error("Disconnected"));
  await expect(uploadFile(file, "receipt", vi.fn())).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  expect(storage.removeItem).not.toHaveBeenCalled();
});

it.each(["-2", "0.5", "3", "blocked"])(
  "uploads from the beginning with a %s marker",
  async (marker) => {
    const { storage, send } = setup(marker);
    if (marker === "blocked") {
      const blocked = () => {
        throw new Error("Storage disabled");
      };
      storage.getItem.mockImplementation(blocked);
      storage.setItem.mockImplementation(blocked);
      storage.removeItem.mockImplementation(blocked);
    }
    const parts: string[] = [];
    send.mockImplementation(async (_, options) => {
      const form = options?.body as FormData;
      parts.push(String(form.get("index")));
      return Response.json(
        form.has("file") ? { next: 1 } : { id: "test", name: file.name },
      );
    });
    await expect(uploadFile(file, "proof", vi.fn())).resolves.toMatchObject({
      id: "test",
    });
    expect(parts).toEqual(["0", "1"]);
  },
);
