import Link from "next/link";

export default function NotFound() {
  return (
    <main className="container section stack reading">
      <h1 className="page-title">Page not found</h1>
      <p className="muted">The link may have changed, or this product is only described in Arabic.</p>
      <div className="row">
        <Link className="button" href="/en">English home</Link>
        <Link className="button secondary" href="/products" lang="ar" dir="rtl">كل المطبوعات</Link>
      </div>
    </main>
  );
}
