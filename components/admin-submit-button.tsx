"use client";

import { useFormStatus } from "react-dom";

/**
 * Submit button that disables itself while its Server Action is pending.
 *
 * Prevents accidental duplicate submissions (double clicks) on admin forms.
 * Server-side lifecycle functions are still idempotent; this is only a UX
 * guard so the browser cannot queue two identical POSTs.
 */
export function AdminSubmitButton({
  children,
  className,
  pendingLabel = "جارٍ الحفظ…",
}: {
  children: React.ReactNode;
  className?: string;
  pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingLabel : children}
    </button>
  );
}
