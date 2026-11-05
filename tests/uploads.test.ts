import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("uploads validate extension, MIME, signature, size, and count", async () => {
  const dir = path.join(os.tmpdir(), `matba3ty-uploads-${process.pid}-${Date.now()}`);
  process.env.UPLOAD_DIR = dir;
  process.env.MAX_UPLOAD_MB = "1";

  const uploads = await import("../lib/uploads");

  function file(bytes: number[], name: string, type: string): File {
    return new File([new Uint8Array(bytes)], name, { type });
  }

  try {
    const pdfBytes = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
    const saved = await uploads.saveUpload(
      file(pdfBytes, "تصميم.pdf", "application/pdf"),
    );
    assert.ok(!("error" in saved));
    if ("error" in saved) return;
    assert.equal(saved.originalName, "تصميم.pdf");
    assert.equal(saved.mime, "application/pdf");
    assert.match(saved.storedName, /^[0-9a-f-]{36}\.pdf$/);
    assert.equal(saved.size, pdfBytes.length);
    assert.equal(fs.existsSync(uploads.uploadPath(saved.storedName)), true);

    const badSignature = await uploads.saveUpload(
      file([0x74, 0x65, 0x78, 0x74], "fake.pdf", "application/pdf"),
    );
    assert.ok("error" in badSignature);

    const wrongExtension = await uploads.saveUpload(
      file(pdfBytes, "virus.exe", "application/octet-stream"),
    );
    assert.ok("error" in wrongExtension);

    const wrongMime = await uploads.saveUpload(
      file([0x89, 0x50, 0x4e, 0x47], "image.png", "application/pdf"),
    );
    assert.ok("error" in wrongMime);

    const oversized = await uploads.saveUpload(
      file([0x25, 0x50, 0x44, 0x46, ...new Array(1024 * 1024 + 1).fill(0)], "big.pdf", "application/pdf"),
    );
    assert.ok("error" in oversized);

    const countBefore = fs.readdirSync(dir).length;
    const tooMany = await uploads.saveUploads(
      Array.from({ length: uploads.MAX_FILES_PER_UPLOAD + 1 }, (_, index) =>
        file(pdfBytes, `file-${index}.pdf`, "application/pdf"),
      ),
    );
    assert.ok("error" in tooMany);
    assert.equal(fs.readdirSync(dir).length, countBefore);

    const none = await uploads.saveUploads([]);
    assert.deepEqual(none, { saved: [] });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
    delete process.env.MAX_UPLOAD_MB;
  }
});
