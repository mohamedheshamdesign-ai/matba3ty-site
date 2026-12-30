"use client";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

interface Installer extends Event {
  prompt(): Promise<unknown>;
}

const standaloneQuery = "(display-mode: standalone)";

function isStandalone() {
  return (
    window.matchMedia(standaloneQuery).matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function watchDisplay(sync: () => void) {
  const display = window.matchMedia(standaloneQuery);
  display.addEventListener?.("change", sync);
  window.addEventListener("pageshow", sync);
  return () => {
    display.removeEventListener?.("change", sync);
    window.removeEventListener("pageshow", sync);
  };
}

export function InstallGuidance({ children }: { children: ReactNode }) {
  const standalone = useSyncExternalStore(
    watchDisplay,
    isStandalone,
    () => false,
  );
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const done = () => setInstalled(true);
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, []);
  if (standalone)
    return <p role="status">أنت فاتح مطبعتي كتطبيق. مش محتاج تثبّته تاني.</p>;
  if (installed)
    return (
      <p role="status">تم تثبيت مطبعتي. افتح التطبيق من أيقونته على جهازك.</p>
    );
  return children;
}

const NO_WORKER = "matba3ty:no-worker";

export function AppStatus() {
  const [offline, setOffline] = useState(false);
  const [install, setInstall] = useState<Installer>();
  const path = usePathname();
  useEffect(() => {
    function refreshStatus() {
      setOffline(!navigator.onLine);
    }
    async function syncConnection() {
      refreshStatus();
      if (!navigator.onLine || !("serviceWorker" in navigator)) return;
      try {
        // Once it is there the browser looks for a newer one by itself on
        // each visit. Asking again on every page made a visitor whose
        // blocker or network stops this file see the same error all day.
        if (sessionStorage.getItem(NO_WORKER)) return;
        const kept = await navigator.serviceWorker.getRegistration();
        const worker = kept?.installing ?? kept?.waiting ?? kept?.active;
        if (worker && new URL(worker.scriptURL).pathname + new URL(worker.scriptURL).search === "/sw.js") return;
        await navigator.serviceWorker.register("/sw.js", {
          updateViaCache: "none",
        });
      } catch {
        // The shop works without it. The next visit tries again.
        try { sessionStorage.setItem(NO_WORKER, "1"); } catch { /* Storage is closed too. */ }
      }
    }
    function syncDisplay() {
      if (isStandalone()) {
        document.documentElement.dataset.standalone = "true";
        setInstall(undefined);
      } else delete document.documentElement.dataset.standalone;
    }
    const stopWatching = watchDisplay(syncDisplay);
    const timer = window.setTimeout(() => {
      syncDisplay();
      void syncConnection();
    }, 0);
    function ready(e: Event) {
      e.preventDefault();
      if (isStandalone()) return;
      setInstall(e as Installer);
    }
    const done = () => setInstall(undefined);
    // The failure may have been the network itself, so it gets another try.
    const reconnect = () => {
      try { sessionStorage.removeItem(NO_WORKER); } catch { /* Nothing was kept. */ }
      void syncConnection();
    };
    // A suspended tab or standalone app can miss network events.
    window.addEventListener("pageshow", refreshStatus);
    document.addEventListener("visibilitychange", refreshStatus);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", syncConnection);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", done);
    return () => {
      clearTimeout(timer);
      stopWatching();
      delete document.documentElement.dataset.standalone;
      window.removeEventListener("pageshow", refreshStatus);
      document.removeEventListener("visibilitychange", refreshStatus);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", syncConnection);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  return (
    <>
      {offline && (
        <div role="alert" className={path.startsWith("/admin") ? "offline at-top" : "offline"}>
          {path.startsWith("/admin")
            ? "النت فصل. سيب الصفحة مفتوحة، واحفظ لما الاتصال يرجع."
            : "النت فصل. حالة طلبك ممكن تكون قديمة — راجع صفحة التتبّع أول ما يرجع الاتصال."}
        </div>
      )}
      {install && !offline && path === "/install" && (
        <div className="install-prompt">
          <button
            className="button"
            onClick={async () => {
              setInstall(undefined);
              try {
                await install.prompt();
              } catch {
                // The browser declined the prompt. Keep the manual guide visible.
              }
            }}
          >
            ثبّت مطبعتي على جهازك
          </button>
        </div>
      )}
    </>
  );
}
