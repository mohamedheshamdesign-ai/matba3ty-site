// Fixed at build time; public access is independent of the private preview gate.
export const isPrelaunch = () => process.env.NEXT_PUBLIC_MATBA3TY_PRELAUNCH === "true";
