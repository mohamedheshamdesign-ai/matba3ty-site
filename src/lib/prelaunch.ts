// Fixed at build time; public access is independent of the private preview gate.
export const isPrelaunch = () => process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true";

/** An order only for review: no money, production or delivery on it.
 * On the public shop an order is real once the team records it. The
 * `prelaunch` mark stays on it, because it also keeps preview data out. */
export const reviewOnly = (order: { prelaunch?: true; open?: true }) =>
  !order.open && (isPrelaunch() || order.prelaunch === true);
