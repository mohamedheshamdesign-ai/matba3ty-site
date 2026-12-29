import type { State } from "./storage";

const preview = /^(staging|demo)\.|^notification\.preview$/;

/** The activity the owner of the public shop may read. The first saved data
 * came from a private preview, so an entry is shown only when it was made by
 * someone who works here (under any name they had), or by a customer on a record of this shop. */
export function publicAudit(state: Pick<State, "audit" | "staff" | "formerStaffNames" | "orders" | "quotations">) {
  const people = new Set([...state.staff.map((person) => person.name), ...(state.formerStaffNames ?? [])]);
  const records = new Set([
    ...state.orders.filter((order) => order.prelaunch).map((order) => order.number),
    ...(state.quotations ?? []).filter((quote) => quote.prelaunch).map((quote) => quote.number),
  ]);
  return state.audit.filter(({ actor, action, details }) => {
    if (preview.test(action) || actor === "staging") return false;
    const named = details.match(/\b(?:MT|Q)-[A-Z0-9]+/g) ?? [];
    if (named.some((number) => !records.has(number))) return false;
    return people.has(actor) || named.length > 0;
  });
}
