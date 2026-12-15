"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { debugEvent, stagingNotice } from "@/lib/staging";

export function StagingBanner() {
  const notice = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => {
    const element = notice.current!;
    const resize = new ResizeObserver(() => document.documentElement.style.setProperty("--notice-height", `${element.offsetHeight}px`));
    resize.observe(element);
    function search(event: SubmitEvent) {
      if (event.target instanceof HTMLFormElement && event.target.elements.namedItem("q")) debugEvent("search_performed");
    }
    document.addEventListener("submit", search, true);
    return () => { resize.disconnect(); document.removeEventListener("submit", search, true); };
  }, []);
  useEffect(() => {
    if (path.startsWith("/products/")) debugEvent("product_viewed");
    if (path === "/cart") debugEvent("begin_checkout");
  }, [path]);
  return <div className="stage-notice" ref={notice}>
    <span>تجربة فقط · استخدم بيانات وملفات وهمية</span>
    <span dir="ltr" lang="en">{stagingNotice} <b>PREVIEW — NOT FINAL</b></span>
  </div>;
}
