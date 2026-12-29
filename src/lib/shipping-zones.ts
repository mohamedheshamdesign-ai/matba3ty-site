import { foldSearchText } from "./discovery";
import { GOVERNORATES } from "./governorates";
import type { ShopConfig } from "./schema";

// The shipping page always lists Egypt's governorates, ready to price. Only
// the ones the owner priced are stored, so an empty line never reaches the
// policies page or a new order.
export type Zone = ShopConfig["shipping"][number];

/** Stored while no governorate has a price: the shop needs one record. */
export const NO_ZONE: Zone = { id: "delivery-confirmation", name: "تأكيد التوصيل بعد المراجعة", fee: "0", enabled: false };

const IDS = [
  "cairo", "giza", "alexandria", "qalyubia", "sharqia", "dakahlia",
  "gharbia", "monufia", "beheira", "kafr-el-sheikh", "damietta", "port-said",
  "ismailia", "suez", "fayoum", "beni-suef", "minya", "asyut",
  "sohag", "qena", "luxor", "aswan", "red-sea", "new-valley",
  "matrouh", "north-sinai", "south-sinai",
];

/** «محافظة اسكندرية» and «الإسكندرية» are the same place. */
const place = (name: string) =>
  foldSearchText(name).trim().replace(/^محافظه\s+/, "").replace(/^ال/, "").replace(/\s+/g, "");
/** One governorate, however each side writes its name. */
export const samePlace = (a: string, b: string) => place(a) !== "" && place(a) === place(b);
const known = new Set(GOVERNORATES.map(place));
export const isGovernorate = (name: string) => known.has(place(name));

/** What the page shows: every governorate, then any area of the owner's own.
 * An empty fee means «we do not ship there». */
export function zoneRows(stored: readonly Zone[]): Zone[] {
  const rest = stored.filter((zone) => zone.name.trim() && zone.id !== NO_ZONE.id);
  const taken = new Set(rest.map((zone) => zone.id));
  const rows = GOVERNORATES.map((name, index): Zone => {
    const found = rest.findIndex((zone) => place(zone.name) === place(name));
    if (found >= 0) {
      const [zone] = rest.splice(found, 1);
      return { ...zone, name, fee: !zone.enabled && Number(zone.fee) === 0 ? "" : zone.fee };
    }
    return { id: taken.has(IDS[index]) ? `${IDS[index]}-gov` : IDS[index], name, fee: "", enabled: false };
  });
  return [...rows, ...rest];
}

/** What is stored: priced governorates in the usual order, then the rest. */
export function storedZones(rows: readonly Zone[]): Zone[] {
  const zones = rows
    .map((zone) => ({ ...zone, fee: zone.fee.replace(/\.$/, "") }))
    .filter((zone) => zone.fee || !isGovernorate(zone.name))
    .map((zone) => (zone.fee ? zone : { ...zone, fee: "0", enabled: false }));
  return zones.length ? zones : [NO_ZONE];
}

/** Typing the first price opens the governorate; clearing it closes it. */
export const withFee = (zone: Zone, fee: string): Pick<Zone, "fee" | "enabled"> =>
  ({ fee, enabled: fee === "" ? false : zone.fee === "" ? true : zone.enabled });
