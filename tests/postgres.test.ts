import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { it, expect } from "vitest";

it("applies the migration, denies browser reads, limits requests and rejects stale writes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
    await db.exec(
      await readFile("supabase/migrations/202612140001_shop.sql", "utf8"),
    );
    expect(
      (
        await db.query(
          "select public from storage.buckets where id='private-designs'",
        )
      ).rows,
    ).toEqual([{ public: false }]);
    expect(
      (
        await db.query(
          "select relname from pg_class where relname in ('shop_state','request_limits') and relrowsecurity",
        )
      ).rows,
    ).toHaveLength(2);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(db.query("select value from shop_state")).rejects.toThrow(
        /permission denied/,
      );
      await expect(db.query("select save_shop_state(1,'{}')")).rejects.toThrow(
        /permission denied/,
      );
      await db.exec("reset role");
    }
    await db.exec(
      "set role service_role; insert into shop_state(id,value) values(1,'{}')",
    );
    for (const ok of [true, false])
      expect(
        (await db.query("select save_shop_state(1,'{}') as ok")).rows,
      ).toEqual([{ ok }]);
    for (const ok of [true, true, false])
      expect(
        (await db.query("select take_rate_limit('fake',2,60) as ok")).rows,
      ).toEqual([{ ok }]);
  } finally {
    await db.close();
  }
}, 30000);
