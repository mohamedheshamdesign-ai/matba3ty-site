export default function Loading() {
  return (
    <div
      className="mx-auto flex min-h-[50vh] w-full max-w-6xl items-center justify-center px-4 py-16"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <span
          className="size-10 animate-spin rounded-full border-4 border-line border-t-brand"
          aria-hidden
        />
        <p className="text-sm text-ink-secondary">جاري التحميل…</p>
      </div>
    </div>
  );
}
