import { readFile } from "node:fs/promises";
import path from "node:path";
import { checkBackup } from "../src/lib/backup";

async function main() {
  const filename = process.argv[2];
  if (!filename || path.extname(filename).toLowerCase() !== ".json") {
    console.error("Provide the path to a shop backup JSON file.");
    process.exitCode = 1;
    return;
  }
  const result = checkBackup(JSON.parse(await readFile(filename, "utf8")));
  console.log(result);
  console.log(
    "Checked shop records and links only. Verify private files and Auth separately.",
  );
}

main().catch(() => {
  console.error(
    "Could not verify the backup. Check the file, format, checksum and attachment links before restoring.",
  );
  process.exitCode = 1;
});
