import React, {useEffect, useState} from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';

export const NAVY = '#172039';
export const MAGENTA = '#ae007d';
export const GOLD = '#ffcd38';
export const PAPER = '#fafbfe';
export const GREEN = '#0e7a3e';
export const INK_SOFT = '#4a5570';
export const FONT = "'IBM Plex Sans Arabic', sans-serif";

// Load IBM Plex Sans Arabic (woff2 copied into public/fonts) and block the
// render until the font is actually ready, so Arabic is shaped by the real font.
export const FontLoader: React.FC = () => {
  const [handle] = useState(() => delayRender('loading IBM Plex Sans Arabic'));
  useEffect(() => {
    let done = false;
    const finish = () => { if (!done) { done = true; continueRender(handle); } };
    const loads = [
      new FontFace('IBM Plex Sans Arabic', `url(${staticFile('fonts/arabic-regular.woff2')}) format('woff2')`, {weight: '400'}),
      new FontFace('IBM Plex Sans Arabic', `url(${staticFile('fonts/arabic-bold.woff2')}) format('woff2')`, {weight: '700'}),
    ];
    Promise.all(loads.map((f) => f.load().then((loaded) => { (document as any).fonts.add(loaded); })))
      .then(() => (document as any).fonts.ready)
      .then(finish)
      .catch(finish);
    const t = setTimeout(finish, 8000);
    return () => clearTimeout(t);
  }, [handle]);
  return null;
};

// Calm paper background with soft brand blobs + dot grid. `dark` = navy version.
export const Bg: React.FC<{dark?: boolean}> = ({dark}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const drift = Math.sin((frame / durationInFrames) * Math.PI * 2) * 14;
  return (
    <AbsoluteFill style={{backgroundColor: dark ? NAVY : PAPER, overflow: 'hidden'}}>
      <div style={{position: 'absolute', width: 560, height: 560, borderRadius: '50%', background: dark ? 'rgba(174,0,125,0.28)' : 'rgba(174,0,125,0.10)', top: -220 + drift, insetInlineStart: -160, filter: 'blur(2px)'}} />
      <div style={{position: 'absolute', width: 480, height: 480, borderRadius: '50%', background: dark ? 'rgba(255,205,56,0.16)' : 'rgba(255,205,56,0.22)', bottom: -240 - drift, insetInlineEnd: -140}} />
      <div style={{position: 'absolute', width: 380, height: 380, borderRadius: '50%', background: dark ? 'rgba(250,251,254,0.06)' : 'rgba(23,32,57,0.06)', bottom: -160, insetInlineStart: '38%'}} />
      <AbsoluteFill style={{backgroundImage: `radial-gradient(${dark ? 'rgba(250,251,254,0.13)' : 'rgba(23,32,57,0.10)'} 2px, transparent 2px)`, backgroundSize: '34px 34px', opacity: 0.5}} />
    </AbsoluteFill>
  );
};

export const Wordmark: React.FC<{dark?: boolean; size?: number; style?: React.CSSProperties}> = ({dark, size = 40, style}) => (
  <div dir="rtl" style={{fontFamily: FONT, fontWeight: 700, fontSize: size, color: dark ? PAPER : NAVY, display: 'flex', alignItems: 'center', gap: size * 0.28, ...style}}>
    <span style={{width: size * 0.34, height: size * 0.34, borderRadius: '50%', background: GOLD, display: 'inline-block', flexShrink: 0}} />
    <span>مطبعتي</span>
  </div>
);

// Abstract sample artwork: brand-colour shapes + wordmark only.
// No client names, logos, testimonials or prices — by design.
export const SampleArt: React.FC<{w: number; h: number; variant?: number; radius?: number}> = ({w, h, variant = 0, radius = 18}) => {
  const palettes = [
    {bg: NAVY, a: MAGENTA, b: GOLD, fg: PAPER},
    {bg: PAPER, a: MAGENTA, b: NAVY, fg: NAVY},
    {bg: MAGENTA, a: GOLD, b: NAVY, fg: PAPER},
    {bg: PAPER, a: GOLD, b: MAGENTA, fg: NAVY},
  ];
  const p = palettes[variant % palettes.length];
  const s = Math.min(w, h);
  return (
    <div style={{width: w, height: h, borderRadius: radius, background: p.bg, position: 'relative', overflow: 'hidden', flexShrink: 0}}>
      <div style={{position: 'absolute', width: s * 0.95, height: s * 0.95, borderRadius: '50%', background: p.a, top: -s * 0.42, insetInlineEnd: -s * 0.3, opacity: 0.92}} />
      <div style={{position: 'absolute', width: s * 0.5, height: s * 0.5, borderRadius: '50%', border: `${Math.max(4, s * 0.045)}px solid ${p.b}`, bottom: -s * 0.18, insetInlineEnd: -s * 0.12}} />
      <div style={{position: 'absolute', top: h * 0.16, insetInlineStart: w * 0.09, display: 'flex', flexDirection: 'column', gap: s * 0.07}}>
        <div style={{width: w * 0.42, height: s * 0.075, borderRadius: 99, background: p.fg}} />
        <div style={{width: w * 0.3, height: s * 0.055, borderRadius: 99, background: p.fg, opacity: 0.55}} />
        <div style={{width: w * 0.34, height: s * 0.055, borderRadius: 99, background: p.fg, opacity: 0.35}} />
      </div>
      <div dir="rtl" style={{position: 'absolute', bottom: h * 0.09, insetInlineStart: w * 0.09, fontFamily: FONT, fontWeight: 700, fontSize: Math.max(16, s * 0.13), color: p.fg, display: 'flex', alignItems: 'center', gap: s * 0.04}}>
        <span style={{width: s * 0.07, height: s * 0.07, borderRadius: '50%', background: GOLD, display: 'inline-block'}} />
        مطبعتي
      </div>
    </div>
  );
};

// Moving finishing sheen (diagonal light band). progress 0..1 across the surface.
export const Sheen: React.FC<{progress: number; strength?: number}> = ({progress, strength = 0.55}) => {
  const x = interpolate(progress, [0, 1], [-60, 160]);
  return (
    <AbsoluteFill style={{overflow: 'hidden', borderRadius: 'inherit', pointerEvents: 'none'}}>
      <div style={{position: 'absolute', top: '-20%', bottom: '-20%', width: '45%', left: `${x}%`, transform: 'skewX(-18deg)', background: `linear-gradient(90deg, transparent, rgba(255,255,255,${strength}), transparent)`}} />
    </AbsoluteFill>
  );
};

export const easeInOut = Easing.inOut(Easing.cubic);
export const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const};

// Periodic 0..1..0 pulse over the whole composition (seamless loop helper).
export const useLoopPulse = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return (1 - Math.cos((frame / durationInFrames) * Math.PI * 2)) / 2;
};

// 0 -> 1 (ease), hold, -> 0 by loop end. For open/peel/rise-and-hold loops.
export const useLoopHold = (riseEnd = 0.32, fallStart = 0.74) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return interpolate(frame / durationInFrames, [0, riseEnd, fallStart, 1], [0, 1, 1, 0], {...clamp, easing: easeInOut});
};
