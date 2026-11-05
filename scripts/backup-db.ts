/**
 * Backup / restore CLI for the Matba3ty SQLite database.
 *
 * Usage:
 *   npm run db:backup                       # snapshot into ./var/backups/
 *   npm run db:backup -- --dest /srv/backups
 *   npm run db:backup -- --database /path/to/file.db
 *   npm run db:restore -- --from ./var/backups/matba3ty-....db
 *   npm run db:restore -- --from <backup> --database <target>
 *
 * Restore requires the app server to be stopped first (see
 * docs/DEPLOYMENT.md). Backup is safe while the app runs.
 */
import fs from "node:fs";
import path from "node:path";
import {
  backupDatabase,
  restoreDatabase,
  resolveDatabasePath,
  timestampedBackupName,
} from "../lib/backup";
import { logErrorEvent, logEvent } from "../lib/logger";

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "";
    args[key] = value;
    if (value) i += 1;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const mode = args.from ? "restore" : "backup";

if (mode === "backup") {
  const source = args.database ? path.resolve(args.database) : resolveDatabasePath();
  const destDir = args.dest
    ? path.resolve(args.dest)
    : path.join(process.cwd(), "var", "backups");
  const destination = path.join(destDir, timestampedBackupName());
  if (!fs.existsSync(source)) {
    console.error(`No database found at ${source}. Run db:migrate first.`);
    process.exit(1);
  }
  try {
    const report = backupDatabase({ sourcePath: source, destinationPath: destination });
    logEvent("backup", `Backup written to ${report.destination}`, {
      bytes: report.bytes,
      integrity: report.integrity,
      userVersion: report.userVersion,
    });
    console.log(`Backup written to ${report.destination}`);
    console.log(`Integrity: ${report.integrity} (user_version ${report.userVersion})`);
    console.log(`Size: ${report.bytes} bytes`);
  } catch (error) {
    logErrorEvent("backup", `Backup failed for ${source}`, error, { source });
    process.exit(1);
  }
} else {
  const backupPath = path.resolve(args.from);
  const target = args.database ? path.resolve(args.database) : resolveDatabasePath();
  try {
    const report = restoreDatabase({ backupPath, targetPath: target });
    logEvent("restore", `Restored backup onto ${report.destination}`, {
      integrity: report.integrity,
      userVersion: report.userVersion,
    });
    console.log(`Restored backup onto ${report.destination}`);
    console.log(`Integrity: ${report.integrity} (user_version ${report.userVersion})`);
  } catch (error) {
    logErrorEvent("restore", `Restore failed from ${backupPath}`, error, { backupPath });
    process.exit(1);
  }
}
