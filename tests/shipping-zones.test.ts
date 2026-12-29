import { describe, expect, it } from "vitest";
import { GOVERNORATES } from "../src/lib/governorates";
import { cleanProductionState } from "../src/lib/production-initialization";
import { configSchema } from "../src/lib/schema";
import { NO_ZONE, storedZones, withFee, zoneRows, type Zone } from "../src/lib/shipping-zones";

const zone = (values: Partial<Zone>): Zone => ({ id: "x", name: "القاهرة", fee: "60", enabled: true, ...values });

describe("shipping by governorate", () => {
  it("lists all 27 governorates before anything is typed, and invents no price", () => {
    const rows = zoneRows([NO_ZONE]);
    expect(rows.map((row) => row.name)).toEqual(GOVERNORATES);
    expect(rows.every((row) => row.fee === "" && !row.enabled)).toBe(true);
    expect(new Set(rows.map((row) => row.id)).size).toBe(27);
    expect(storedZones(rows)).toEqual([NO_ZONE]);
  });

  it("keeps the stored record of a governorate, however its name was typed", () => {
    const rows = zoneRows([
      zone({ id: "alex", name: "محافظة اسكندرية", fee: "80" }),
      zone({ id: "new-1", name: "الجيزه", fee: "65", enabled: false }),
    ]);
    expect(rows).toHaveLength(27);
    expect(rows.find((row) => row.name === "الإسكندرية")).toMatchObject({ id: "alex", fee: "80", enabled: true });
    expect(rows.find((row) => row.name === "الجيزة")).toMatchObject({ id: "new-1", fee: "65", enabled: false });
  });

  it("keeps the owner's own areas after the governorates and drops nameless rows", () => {
    const own = zone({ id: "cairo", name: "استلام من المطبعة", fee: "0" });
    const rows = zoneRows([own, zone({ id: "blank", name: " ", fee: "0" })]);
    expect(rows).toHaveLength(28);
    expect(rows.at(-1)).toEqual(own);
    expect(new Set(rows.map((row) => row.id)).size).toBe(28);
    expect(storedZones(rows)).toEqual([own]);
  });

  it("opens a governorate with its first price, and closes it when cleared", () => {
    const empty = zone({ fee: "", enabled: false });
    expect(withFee(empty, "5")).toEqual({ fee: "5", enabled: true });
    expect(withFee(zone({ enabled: false }), "70")).toEqual({ fee: "70", enabled: false });
    expect(withFee(zone({}), "")).toEqual({ fee: "", enabled: false });
  });

  it("stores only priced governorates, in a form the shop accepts", () => {
    const rows = zoneRows([]).map((row) => (row.name === "أسوان" ? { ...row, ...withFee(row, "120.") }
      : row.name === "القاهرة" ? { ...row, ...withFee(row, "60") } : row));
    const shipping = storedZones(rows);
    expect(shipping).toEqual([
      { id: "cairo", name: "القاهرة", fee: "60", enabled: true },
      { id: "aswan", name: "أسوان", fee: "120", enabled: true },
    ]);
    expect(configSchema.safeParse({ ...cleanProductionState().config, shipping }).success).toBe(true);
    expect(storedZones(zoneRows(shipping))).toEqual(shipping);
  });
});
