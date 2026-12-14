"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="container section">
      <h1 className="page-title">مش قادرين نعرض الصفحة دلوقتي.</h1>
      <p>
        حاول تاني بعد شوية. لو بتجهّز الموقع لأول مرة، راجع إعدادات التشغيل.
      </p>
      <button className="button" onClick={reset}>
        حاول تاني
      </button>
    </main>
  );
}
