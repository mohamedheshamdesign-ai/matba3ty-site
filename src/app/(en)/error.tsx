"use client";
import Link from "next/link";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="container section stack reading">
      <h1 className="page-title">We can’t show this page right now.</h1>
      <p className="muted">The problem is on our side. Please try again in a moment.</p>
      <div className="row">
        <button type="button" className="button" onClick={() => retry()}>Try again</button>
        <Link className="button secondary" href="/en">English home</Link>
      </div>
    </main>
  );
}
