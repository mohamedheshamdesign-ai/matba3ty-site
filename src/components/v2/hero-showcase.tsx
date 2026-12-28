"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, Pause, Play } from "lucide-react";
import { SHOW_BUNDLED_MOTION } from "@/lib/product-video";

/** Products that turn on the home stage. Each needs a live product page. */
const SHOW = [
  { slug: "business-cards", clip: "business-cards-loop", label: "كروت" },
  { slug: "printing-paper-bags", clip: "bags-loop", label: "شنط" },
  { slug: "printing-boxes", clip: "box-rotation", label: "علب" },
  { slug: "flyers", clip: "flyers-loop", label: "فلاير" },
  { slug: "printed-mugs", clip: "mugs-loop", label: "مجات" },
] as const;
const MEDIA = `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/motion`;
/** Each clip turns once in four seconds; two turns, then the next one. */
const TURNS = 2;

function useReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** Turning 3D products on the home page. The poster paints first, one clip
 * is loaded at a time, and nothing moves for visitors who asked for less
 * motion or pressed pause. */
export function HeroShowcase({ slugs, fallback }: { slugs: string[]; fallback: ReactNode }) {
  const show = SHOW.filter((item) => slugs.includes(item.slug));
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [picked, setPicked] = useState(false);
  const turns = useRef(0);
  const video = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const current = show[Math.min(active, show.length - 1)];
  const still = paused || (reduced && !picked);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    turns.current = 0;
    if (still) {
      element.pause();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) element.play().catch(() => {});
      else element.pause();
    }, { threshold: 0.25 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, still]);

  if (!SHOW_BUNDLED_MOTION || !current) return <>{fallback}</>;

  function nextTurn() {
    turns.current += 1;
    if (!picked && turns.current >= TURNS && show.length > 1) setActive((value) => (value + 1) % show.length);
    else video.current?.play().catch(() => {});
  }

  return (
    <div className="hero-stage" role="group" aria-label="نماذج متحركة للمطبوعات">
      <div className="hero-stage-frame">
        <video key={current.clip} ref={video} muted playsInline preload="none"
          poster={`${MEDIA}/${current.clip}-poster.webp`} src={`${MEDIA}/${current.clip}.mp4`}
          width={960} height={720} aria-hidden="true" tabIndex={-1} onEnded={nextTurn} />
        <button type="button" className="hero-stage-pause"
          aria-label={still ? "شغّل الحركة" : "وقّف الحركة"}
          onClick={() => {
            setPicked(true);
            setPaused(!still);
          }}>
          {still ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
        </button>
        <Link className="hero-stage-link" href={`/products/${current.slug}`}>
          اطبع {current.label} <ChevronLeft size={18} aria-hidden="true" />
        </Link>
      </div>
      <div className="hero-stage-tabs">
        {show.map((item, index) => (
          <button key={item.slug} type="button" aria-pressed={index === active}
            onClick={() => {
              setPicked(true);
              setPaused(false);
              setActive(index);
            }}>
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
