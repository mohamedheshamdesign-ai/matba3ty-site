export default function Loading() {
  return (
    <main className="container skeleton-page" aria-busy="true">
      <p role="status" className="sr-only">جاري تحميل الصفحة…</p>
      <div className="skeleton-block skeleton-title" aria-hidden="true" />
      <div className="skeleton-grid" aria-hidden="true">
        <div className="skeleton-block skeleton-card" />
        <div className="skeleton-block skeleton-card" />
        <div className="skeleton-block skeleton-card" />
      </div>
    </main>
  );
}
