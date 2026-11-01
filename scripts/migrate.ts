import { getDatabasePath, getDb } from "../lib/db";

getDb();
console.log(`Database ready at ${getDatabasePath()}`);
