"use client";
import type { ComponentProps, MouseEvent } from "react";
import { adminPath, type AdminPlace } from "@/lib/admin-links";

/** A place in the dashboard as a real link: a normal press stays on this
 * page, and any other way of opening a link works as it does everywhere. */
export function AdminLink({ to, go, ...rest }: { to: AdminPlace; go: () => void } & Omit<ComponentProps<"a">, "href" | "onClick">) {
  return <a {...rest} href={adminPath(to)} onClick={(event: MouseEvent) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go();
  }} />;
}
