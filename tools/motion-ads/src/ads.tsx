import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Bg, FontLoader, GOLD, GREEN, MAGENTA, NAVY, PAPER, SampleArt, Sheen, Wordmark, clamp} from './shared';

export type AdProps = {
  productName: string;
  priceLine: string;
  turnaroundLine: string;
  ctaLine: string;
};

// Data-driven ad template. One component, three aspect ratios
// (9:16 / 1:1 / 16:9) chosen by the composition's width/height.
export const AdTemplate: React.FC<AdProps> = ({productName, priceLine, turnaroundLine, ctaLine}) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames: d} = useVideoConfig();
  const wide = width > height;
  const square = width === height;
  const u = Math.min(width, height) / 1080; // unit scale
  const enter = (delay: number) => spring({frame: frame - delay, fps, config: {damping: 200, stiffness: 90, mass: 0.9}});
  const fade = (delay: number) => interpolate(frame, [delay, delay + 14], [0, 1], clamp);
  const float = Math.sin((frame / d) * Math.PI * 2) * 10 * u;
  const sheen = interpolate(frame, [d * 0.45, d * 0.8], [0, 1], clamp);
  const artW = (wide ? 760 : 700) * u;
  const artH = (wide ? 500 : 470) * u;

  const visual = (
    <div style={{position: 'relative', transform: `translateY(${float + (1 - enter(6)) * 60 * u}px) rotate(${-2 + enter(6) * 2}deg)`, opacity: fade(6)}}>
      <div style={{position: 'absolute', inset: 0, transform: 'rotate(-6deg) translate(-26px, 20px)', opacity: 0.85}}>
        <SampleArt w={artW} h={artH} variant={3} radius={30 * u} />
      </div>
      <div style={{position: 'relative', borderRadius: 30 * u, overflow: 'hidden', boxShadow: '0 40px 90px rgba(0,0,0,0.4)'}}>
        <SampleArt w={artW} h={artH} variant={0} radius={30 * u} />
        <Sheen progress={sheen} strength={0.45} />
      </div>
    </div>
  );

  const copy = (
    <div dir="rtl" style={{display: 'flex', flexDirection: 'column', alignItems: wide ? 'flex-start' : 'center', textAlign: wide ? 'right' : 'center', gap: 30 * u}}>
      <div style={{fontWeight: 700, fontSize: (wide ? 118 : 132) * u, lineHeight: 1.15, color: PAPER, opacity: fade(14), transform: `translateY(${(1 - enter(14)) * 46 * u}px)`}}>{productName}</div>
      <div style={{background: MAGENTA, color: '#fff', fontWeight: 700, fontSize: 62 * u, padding: `${20 * u}px ${52 * u}px`, borderRadius: 99, opacity: fade(24), transform: `scale(${0.85 + enter(24) * 0.15})`, boxShadow: '0 18px 44px rgba(174,0,125,0.45)'}}>{priceLine}</div>
      {turnaroundLine && <div style={{fontSize: 52 * u, color: 'rgba(250,251,254,0.88)', opacity: fade(34), transform: `translateY(${(1 - enter(34)) * 30 * u}px)`}}>{turnaroundLine}</div>}
      <div style={{background: GREEN, color: '#fff', fontWeight: 700, fontSize: 58 * u, padding: `${24 * u}px ${64 * u}px`, borderRadius: 99, opacity: fade(44), transform: `scale(${0.85 + enter(44) * 0.15})`, display: 'flex', alignItems: 'center', gap: 18 * u, boxShadow: '0 18px 44px rgba(14,122,62,0.45)'}}>
        <span style={{width: 20 * u, height: 20 * u, borderRadius: '50%', background: GOLD, display: 'inline-block'}} />
        {ctaLine}
      </div>
    </div>
  );

  return (
    <AbsoluteFill dir="rtl" style={{fontFamily: "'IBM Plex Sans Arabic', sans-serif"}}>
      <FontLoader />
      <Bg dark />
      <div style={{position: 'absolute', top: 54 * u, insetInlineStart: 64 * u, zIndex: 5, opacity: fade(0)}}>
        <Wordmark dark size={54 * u} />
      </div>
      <div style={{position: 'absolute', bottom: 0, insetInlineStart: 0, width: '100%', height: 14 * u, background: GOLD, zIndex: 5}} />
      <AbsoluteFill style={{flexDirection: wide ? 'row' : 'column', justifyContent: 'center', alignItems: 'center', gap: (wide ? 90 : square ? 64 : 110) * u, padding: `${(wide ? 70 : 130) * u}px ${80 * u}px`, boxSizing: 'border-box'}}>
        {visual}
        {copy}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
