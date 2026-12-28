"use client";
import Link from "next/link";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="container section stack reading">
      <h1 className="page-title">مش قادرين نعرض الصفحة دلوقتي.</h1>
      <p className="muted">المشكلة من عندنا مش من عندك. سلتك محفوظة على جهازك — جرّب تاني بعد شوية.</p>
      <div className="row">
        <button type="button" className="button" onClick={() => retry()}>حاول تاني</button>
        <Link className="button secondary" href="/">الرئيسية</Link>
        <Link className="button secondary" href="/contact">تواصل معانا</Link>
      </div>
    </main>
  );
}
