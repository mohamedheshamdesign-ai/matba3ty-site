"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

interface Installer extends Event {
  prompt(): Promise<unknown>;
}

export function AppStatus() {
  const [offline, setOffline] = useState(false);
  const [install, setInstall] = useState<Installer>();
  const path = usePathname();
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    const timer = window.setTimeout(sync, 0);
    function ready(e: Event) {
      e.preventDefault();
      setInstall(e as Installer);
    }
    const done = () => setInstall(undefined);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {});
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  return (
    <>
      {offline && (
        <div role="alert" className="offline">
          الاتصال مقطوع. راجع حالة طلبك بعد رجوع الإنترنت قبل إعادة الإرسال أو
          الدفع.
        </div>
      )}
      {install && path === "/install" && (
        <div className="install-prompt">
          <button
            className="button"
            onClick={async () => {
              setInstall(undefined);
              await install.prompt();
            }}
          >
            ثبّت مطبعتي على جهازك
          </button>
        </div>
      )}
    </>
  );
}
