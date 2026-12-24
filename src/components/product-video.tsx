"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ProductVideo as ProductVideoData } from "@/lib/product-video";
import { trackConversion } from "@/lib/analytics-events";

/** Calm product loop: poster first, loads/plays only while visible,
 * muted + playsInline, paused off-screen, never autoplays for
 * prefers-reduced-motion (poster + explicit play button instead). */
export function ProductVideo({ video, productName, inGallery = false }: {
  video: ProductVideoData;
  productName: string;
  inGallery?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const reduced = useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  const [manualPlay, setManualPlay] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (visible && (!reduced || manualPlay)) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [visible, reduced, manualPlay]);

  return (
    <figure className={`product-video${inGallery ? " product-video-gallery" : ""}`}>
      <video
        ref={ref}
        src={visible || manualPlay ? video.src : undefined}
        poster={video.poster || undefined}
        muted
        loop
        playsInline
        preload="none"
        aria-label={video.alt}
        onPlay={() => trackConversion("product_video_play", { product_name: productName })}
      />
      {reduced && !manualPlay && (
        <button
          type="button"
          className="product-video-play"
          onClick={() => setManualPlay(true)}
          aria-label={`تشغيل فيديو ${productName}`}
        >
          ▶ شغّل الفيديو
        </button>
      )}
      <figcaption>فيديو توضيحي، والمنتج النهائي حسب اختياراتك وتصميمك.</figcaption>
    </figure>
  );
}
