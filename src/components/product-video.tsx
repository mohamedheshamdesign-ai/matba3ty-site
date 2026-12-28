"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ProductVideo as ProductVideoData } from "@/lib/product-video";
import { trackConversion } from "@/lib/analytics-events";

/** Calm product loop: poster first, loads/plays only while visible,
 * muted + playsInline, paused off-screen, never autoplays for
 * prefers-reduced-motion (poster + explicit play button instead). */
export function ProductVideo({ video, productName }: {
  video: ProductVideoData;
  productName: string;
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
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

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

  // Broken/missing source: never leave a dead player — owned poster +
  // text fallback instead (launch audit D4).
  if (failed) {
    return (
      <figure className="product-video">
        {video.poster
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={video.poster} alt={video.alt} loading="lazy" />
          : null}
        <figcaption>{video.alt} — الفيديو مش متاح دلوقتي، والمنتج النهائي حسب اختياراتك وتصميمك.</figcaption>
      </figure>
    );
  }

  return (
    <figure className="product-video">
      <video
        ref={ref}
        src={visible || manualPlay ? video.src : undefined}
        poster={video.poster || undefined}
        muted
        loop
        playsInline
        preload="none"
        aria-label={video.alt}
        onPlay={() => {
          setPlaying(true);
          trackConversion("product_video_play", { product_name: productName });
        }}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      {/* Always offer an explicit play control while paused, so the
          loop never reads as unplayable media (audit D4) — not only
          for prefers-reduced-motion. */}
      {!playing && (
        <button
          type="button"
          className="product-video-play"
          onClick={() => {
            setManualPlay(true);
            ref.current?.play().catch(() => {});
          }}
          aria-label={`شغّل الفيديو: ${productName}`}
        >
          <span aria-hidden="true">▶</span> شغّل الفيديو
        </button>
      )}
      <figcaption>فيديو توضيحي، والمنتج النهائي حسب اختياراتك وتصميمك.</figcaption>
    </figure>
  );
}
