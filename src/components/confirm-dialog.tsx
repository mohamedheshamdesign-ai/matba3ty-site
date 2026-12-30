"use client";

// One question before anything that is hard to take back. It names the thing
// and says what happens, instead of the browser's own small box.
import { useEffect, useRef, useState } from "react";

export interface Question {
  /** What is asked, naming the thing: «تحذف كوبون RAMADAN؟» */
  title: string;
  /** What happens if they say yes. */
  effect?: string;
  /** The button that does it, as a verb: «احذفه». */
  yes: string;
  no?: string;
  /** Nothing here brings it back. */
  danger?: boolean;
}
type Asked = Question & { answer: (yes: boolean) => void };

let show: ((asked: Asked) => void) | undefined;

/** Resolves true only when the person pressed the button that does it. */
export function ask(question: Question): Promise<boolean> {
  return new Promise((answer) => {
    // Without the dialog on the page nothing risky may go through.
    if (!show) return answer(false);
    show({ ...question, answer });
  });
}

/** Rendered once in the dashboard. */
export function ConfirmDialog() {
  const [asked, setAsked] = useState<Asked>();
  const box = useRef<HTMLDialogElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    show = (next) => {
      back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setAsked((now) => { now?.answer(false); return next; });
    };
    return () => { show = undefined; };
  }, []);
  useEffect(() => {
    if (!asked) return;
    if (!box.current?.open) box.current?.showModal();
    // The browser would pick the first button, which is the risky one.
    safe.current?.focus();
  }, [asked]);
  if (!asked) return null;
  const close = (yes: boolean) => {
    box.current?.close();
    setAsked(undefined);
    asked.answer(yes);
    const target = back.current;
    requestAnimationFrame(() => { if (target?.isConnected && document.activeElement === document.body) target.focus({ preventScroll: true }); });
  };
  return (
    <dialog ref={box} className="confirm-dialog" role="alertdialog" aria-labelledby="confirm-title" aria-describedby={asked.effect ? "confirm-effect" : undefined}
      onCancel={(event) => { event.preventDefault(); close(false); }}
      onClick={(event) => { if (event.target === box.current) close(false); }}>
      <div>
        <h2 id="confirm-title">{asked.title}</h2>
        {asked.effect && <p id="confirm-effect">{asked.effect}</p>}
        <div className="confirm-actions">
          <button type="button" className={`button${asked.danger ? " danger" : ""}`} onClick={() => close(true)}>{asked.yes}</button>
          {/* The safe answer has the focus, so Enter never does the risky one. */}
          <button type="button" ref={safe} className="button secondary" onClick={() => close(false)}>{asked.no ?? "رجوع"}</button>
        </div>
      </div>
    </dialog>
  );
}
