"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Pause, Play } from "lucide-react";
import { versioned } from "@/lib/product-image";
import { SHOW_BUNDLED_MOTION } from "@/lib/product-video";
import type { HeroPiece } from "@/lib/hero-stage";
import { useCalm } from "./motion";

const MEDIA = `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/motion`;
/** Each clip turns once in four seconds; two turns, then the next one. */
const TURNS = 2;

/** Turning 3D products on the home page. The poster paints first, one clip
 * is loaded at a time, and nothing moves for visitors who asked for less
 * motion or pressed pause. The show also waits while someone is on its tabs. */
export function HeroShowcase({ pieces, onShow, fallback }: {
  pieces: HeroPiece[];
  /** Tells the page which piece is on, so the price line can follow. */
  onShow: (index: number) => void;
  fallback: ReactNode;
}) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [picked, setPicked] = useState(false);
  /** The mouse and the keyboard hold it separately: one leaving is not both. */
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const turns = useRef(0);
  const video = useRef<HTMLVideoElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const calm = useCalm();
  const current = pieces[Math.min(active, pieces.length - 1)];
  const still = paused || (calm && !picked);
  const waits = still || ((hovered || focused) && !picked);

  useEffect(() => { turns.current = 0; }, [active]);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (waits) {
      element.pause();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) element.play().catch(() => {});
      else element.pause();
    }, { threshold: 0.25 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, waits]);

  if (!SHOW_BUNDLED_MOTION || !current) return <>{fallback}</>;

  function show(index: number) {
    setActive(index);
    onShow(index);
  }
  function nextTurn() {
    turns.current += 1;
    if (!picked && turns.current >= TURNS && pieces.length > 1) show((active + 1) % pieces.length);
    else video.current?.play().catch(() => {});
  }

  return (
    <div className="hero-stage" role="group" aria-label="نماذج متحركة للمطبوعات">
      <div className="hero-stage-frame">
        <video key={current.clip} ref={video} muted playsInline preload="none"
          poster={versioned(`${MEDIA}/${current.clip}-poster.webp`)} src={versioned(`${MEDIA}/${current.clip}.mp4`)}
          width={960} height={720} aria-hidden="true" tabIndex={-1} onEnded={nextTurn}
          onTimeUpdate={({ currentTarget: { currentTime, duration } }) => {
            if (line.current && duration)
              line.current.style.transform = `scaleX(${Math.min(1, (turns.current + currentTime / duration) / TURNS)})`;
          }} />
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
      <div className="hero-stage-tabs"
        onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
        {pieces.map((item, index) => (
          <button key={item.slug} type="button" aria-pressed={index === active}
            onClick={() => {
              setPicked(true);
              setPaused(false);
              show(index);
            }}>
            {item.label}
            {/* How long until the next one; gone once the visitor chose. */}
            {index === active && !picked && !still && <span ref={line} className="hero-stage-line" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}
