"use client";
import { useState } from "react";
import { imagePath, type ImageFocus } from "@/lib/product-image";
import { cutShare } from "@/lib/cover-fit";

/** Said only when the shop would cut a visible part of the cover: how much is
 * lost, and one click on the picture to keep the important part. */
export function CoverFocus({ image, focus, onChange }: {
  image: string;
  focus?: ImageFocus;
  onChange: (focus: ImageFocus | undefined) => void;
}) {
  const [cut, setCut] = useState<{ image: string; share: number; across: boolean } | null>(null);
  const known = cut?.image === image ? cut : null;
  const at = focus ?? { x: 50, y: 50 };
  const src = imagePath(image);
  const shown = Boolean(known && known.share >= 15);
  const move = (dx: number, dy: number) =>
    onChange({ x: Math.min(100, Math.max(0, at.x + dx)), y: Math.min(100, Math.max(0, at.y + dy)) });
  return (
    <div className="cover-focus" hidden={!shown}>
      <p className="notice">
        الغلاف {known?.across ? "عريض" : "طولي"}، فالمتجر هيقص حوالي <bdi>{known?.share}٪</bdi> من {known?.across ? "الجنبين" : "فوق وتحت"}.
        دوس على أهم جزء في الصورة عشان يفضل ظاهر.
      </p>
      <div className="cover-focus-row">
        <button type="button" className="cover-focus-pick" aria-label="أهم جزء في الغلاف. دوس عليه، أو حرّكه بالأسهم"
          onClick={(event) => {
            // Enter and space arrive as a click without a place.
            if (event.detail === 0) return;
            const box = event.currentTarget.getBoundingClientRect();
            onChange({
              x: Math.round(((event.clientX - box.left) / box.width) * 100),
              y: Math.round(((event.clientY - box.top) / box.height) * 100),
            });
          }}
          onKeyDown={(event) => {
            const step = { ArrowUp: [0, -10], ArrowDown: [0, 10], ArrowLeft: [-10, 0], ArrowRight: [10, 0] }[event.key];
            if (!step) return;
            event.preventDefault();
            move(step[0], step[1]);
          }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
            setCut({ image, ...cutShare(naturalWidth, naturalHeight) })} />
          <span className="cover-focus-mark" style={{ left: `${at.x}%`, top: `${at.y}%` }} aria-hidden="true" />
        </button>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="cover-focus-card" src={src} alt="" style={{ objectPosition: `${at.x}% ${at.y}%` }} />
          <figcaption>شكلها في كارت المتجر</figcaption>
        </figure>
      </div>
      {focus && <button type="button" className="text-link" onClick={() => onChange(undefined)}>رجّعها للنص</button>}
    </div>
  );
}
