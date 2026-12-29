"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type { ProductVideo as ProductVideoData } from "@/lib/product-video";
import { versioned } from "@/lib/product-image";
import { useCalm } from "./v2/motion";

/** Short silent product clip: poster first, loads and plays only while
 * visible, always with its own pause button, and never by itself for a visitor
 * who asked for less motion or to save data. */
export function ProductVideo({ video, productName }: {
  video: ProductVideoData;
  productName: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const calm = useCalm();
  /** What the visitor chose with the button; nothing chosen yet is null. */
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const moves = wanted ?? !calm;
  /** Asked for once. It then stays, so a pause keeps its place. */
  const [asked, setAsked] = useState(false);
  if (visible && moves && !asked) setAsked(true);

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
    if (visible && moves) el.play().catch(() => {});
    else el.pause();
  }, [visible, moves]);

  // Broken/missing source: never leave a dead player (launch audit D4).
  if (failed) {
    return (
      <figure className="product-video">
        {video.poster
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={versioned(video.poster)} alt={video.alt} loading="lazy" />
          : null}
        <figcaption className="product-video-note">الفيديو مش متاح دلوقتي</figcaption>
      </figure>
    );
  }

  return (
    <figure className="product-video">
      <video
        ref={ref}
        src={asked ? versioned(video.src) : undefined}
        poster={video.poster ? versioned(video.poster) : undefined}
        muted
        loop
        playsInline
        preload="none"
        aria-label={video.alt}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <button
        type="button"
        className="product-video-play"
        onClick={() => setWanted(!playing)}
        aria-label={`${playing ? "وقّف" : "شغّل"} الفيديو: ${productName}`}
      >
        {playing ? <Pause size={18} aria-hidden="true" /> : <><Play size={18} aria-hidden="true" /> شغّل الفيديو</>}
      </button>
    </figure>
  );
}
