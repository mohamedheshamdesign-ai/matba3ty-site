import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {Bg, FontLoader, GOLD, MAGENTA, NAVY, PAPER, SampleArt, Sheen, Wordmark, clamp, easeInOut, useLoopHold} from './shared';

const Shell: React.FC<{children: React.ReactNode}> = ({children}) => (
  <AbsoluteFill dir="rtl" style={{fontFamily: "'IBM Plex Sans Arabic', sans-serif"}}>
    <FontLoader />
    <Bg />
    <div style={{position: 'absolute', top: 34, insetInlineStart: 42, zIndex: 5}}><Wordmark size={36} /></div>
    {children}
  </AbsoluteFill>
);

const Shadow: React.FC<{w: number; opacity?: number; bottom?: number}> = ({w, opacity = 0.22, bottom = 92}) => (
  <div style={{position: 'absolute', bottom, left: '50%', transform: 'translateX(-50%)', width: w, height: 34, borderRadius: '50%', background: NAVY, opacity, filter: 'blur(14px)'}} />
);

/* 1 — Business card flips front/back, sheen passes */
export const CardsLoop: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames: d} = useVideoConfig();
  const rotY = interpolate(frame, [0, d * 0.16, d * 0.44, d * 0.62, d * 0.9, d], [0, 0, 180, 180, 360, 360], {...clamp, easing: easeInOut});
  const lift = Math.abs(Math.sin((rotY * Math.PI) / 180));
  const sheen = (frame % (d / 2)) / (d / 2);
  const face: React.CSSProperties = {position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', borderRadius: 22, overflow: 'hidden'};
  return (
    <Shell>
      <Shadow w={520 - lift * 160} opacity={0.2 - lift * 0.07} bottom={118} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', perspective: 1400}}>
        <div style={{width: 580, height: 340, position: 'relative', transformStyle: 'preserve-3d', transform: `rotateY(${rotY}deg) rotateX(${lift * -4}deg) translateY(${-lift * 26}px)`}}>
          <div style={face}><SampleArt w={580} h={340} variant={0} radius={22} /><Sheen progress={sheen} /></div>
          <div style={{...face, transform: 'rotateY(180deg)'}}><SampleArt w={580} h={340} variant={1} radius={22} /><Sheen progress={sheen} /></div>
        </div>
      </AbsoluteFill>
    </Shell>
  );
};

/* 2 — Flyers fan out / fold back */
export const FlyersLoop: React.FC = () => {
  const open = useLoopHold(0.3, 0.72);
  const pages = [
    {variant: 2, angle: -21, x: -150, y: 26, z: 1},
    {variant: 3, angle: 21, x: 150, y: 26, z: 1},
    {variant: 0, angle: 0, x: 0, y: -18, z: 2},
  ];
  return (
    <Shell>
      <Shadow w={560} bottom={84} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
        <div style={{position: 'relative', width: 340, height: 480, marginTop: 30}}>
          {pages.map((p, i) => (
            <div key={i} style={{position: 'absolute', inset: 0, zIndex: p.z, transformOrigin: '50% 92%', transform: `translate(${p.x * open}px, ${p.y * open}px) rotate(${p.angle * open}deg)`, borderRadius: 16, boxShadow: '0 24px 50px rgba(23,32,57,0.20)'}}>
              <SampleArt w={340} h={480} variant={p.variant} radius={16} />
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </Shell>
  );
};

/* 3 — Sticker peels from its sheet */
export const StickersLoop: React.FC = () => {
  const peel = useLoopHold(0.3, 0.72);
  const colors = [MAGENTA, GOLD, NAVY, '#e8eaf3', GOLD, MAGENTA, '#e8eaf3', NAVY, NAVY, '#e8eaf3', MAGENTA, GOLD];
  return (
    <Shell>
      <Shadow w={560} bottom={96} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
        <div style={{width: 600, height: 440, background: '#ffffff', borderRadius: 24, boxShadow: '0 26px 56px rgba(23,32,57,0.16)', position: 'relative', marginTop: 36, padding: 36, boxSizing: 'border-box'}}>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 26, height: '100%'}}>
            {colors.map((c, i) => (
              <div key={i} style={{borderRadius: '50%', background: c, position: 'relative', opacity: i === 1 ? 1 - peel * 0.85 : 1, boxShadow: 'inset 0 0 0 3px rgba(23,32,57,0.08)'}}>
                <div style={{position: 'absolute', inset: '34%', borderRadius: '50%', background: c === GOLD ? NAVY : PAPER, opacity: 0.9}} />
              </div>
            ))}
          </div>
          {/* peeling hero sticker (over grid cell 2) */}
          <div style={{position: 'absolute', top: 34, left: 176, width: 108, height: 108, transform: `translate(${-peel * 130}px, ${-peel * 150}px) rotate(${-peel * 24}deg) scale(${1 + peel * 0.55})`, filter: `drop-shadow(0 ${10 + peel * 26}px ${14 + peel * 18}px rgba(23,32,57,${0.18 + peel * 0.14}))`}}>
            <div style={{position: 'absolute', inset: 0, borderRadius: '50%', background: `linear-gradient(135deg, ${GOLD} 55%, #e8b81e 78%, #fff3cf 100%)`, overflow: 'hidden'}}>
              <div style={{position: 'absolute', inset: '30%', borderRadius: '50%', background: NAVY}} />
              <div style={{position: 'absolute', inset: '42%', borderRadius: '50%', background: MAGENTA}} />
              {/* fold highlight */}
              <div style={{position: 'absolute', bottom: 0, right: 0, width: `${peel * 62}%`, height: `${peel * 62}%`, background: 'linear-gradient(315deg, rgba(255,255,255,0.95), rgba(255,255,255,0) 70%)', clipPath: 'polygon(100% 0, 100% 100%, 0 100%)'}} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </Shell>
  );
};

/* 4 — Roll-up banner rises from its base */
export const RollUpLoop: React.FC = () => {
  const hold = useLoopHold(0.32, 0.78);
  const rise = 0.04 + hold * 0.96;
  const frame2 = useCurrentFrame();
  const {durationInFrames: dd} = useVideoConfig();
  const sway = Math.sin((frame2 / dd) * Math.PI * 2) * 0.7 * rise;
  const H = 500;
  return (
    <Shell>
      <Shadow w={420} bottom={66} />
      <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 86}}>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `rotate(${sway}deg)`, transformOrigin: '50% 100%'}}>
          <div style={{width: 318, height: H * rise, overflow: 'hidden', position: 'relative', borderRadius: '10px 10px 0 0', boxShadow: '0 18px 44px rgba(23,32,57,0.18)'}}>
            <div style={{position: 'absolute', bottom: 0, left: 0}}><SampleArt w={318} h={H} variant={0} radius={0} /></div>
            <Sheen progress={hold} strength={0.35} />
          </div>
          <div style={{width: 380, height: 40, borderRadius: 12, background: `linear-gradient(180deg, #2b3757, ${NAVY})`, position: 'relative', zIndex: 2, boxShadow: '0 12px 26px rgba(23,32,57,0.3)'}}>
            <div style={{position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', width: 318, height: 7, borderRadius: 99, background: 'rgba(250,251,254,0.35)'}} />
          </div>
          <div style={{width: 300, height: 12, borderRadius: 99, background: '#39466b', marginTop: 5}} />
        </div>
      </AbsoluteFill>
    </Shell>
  );
};

/* 5 — Printed bag opens / rotates slightly */
export const BagsLoop: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames: d} = useVideoConfig();
  const t = (frame / d) * Math.PI * 2;
  const rot = Math.sin(t) * 4.5;
  const open = (1 - Math.cos(t)) / 2;
  return (
    <Shell>
      <Shadow w={400} bottom={88} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
        <div style={{position: 'relative', width: 400, height: 480, marginTop: 44, transform: `rotate(${rot}deg) translateY(${Math.sin(t * 2) * -6}px)`, transformOrigin: '50% 88%'}}>
          {/* handles */}
          <div style={{position: 'absolute', top: -6, left: 78, width: 96, height: 120, border: `13px solid ${NAVY}`, borderBottom: 'none', borderRadius: '90px 90px 0 0', boxSizing: 'border-box'}} />
          <div style={{position: 'absolute', top: -6, right: 78, width: 96, height: 120, border: `13px solid ${NAVY}`, borderBottom: 'none', borderRadius: '90px 90px 0 0', boxSizing: 'border-box', opacity: 0.35}} />
          {/* opening */}
          <div style={{position: 'absolute', top: 86, left: 26, right: 26, height: 26 + open * 34, borderRadius: '50%', background: '#0e1526', zIndex: 2, boxShadow: 'inset 0 8px 14px rgba(0,0,0,0.55)'}} />
          {/* body */}
          <div style={{position: 'absolute', top: 98, left: 0, right: 0, bottom: 0, clipPath: 'polygon(4% 0, 96% 0, 100% 100%, 0 100%)', overflow: 'hidden'}}>
            <SampleArt w={400} h={382} variant={2} radius={0} />
            <div style={{position: 'absolute', top: 0, bottom: 0, left: 0, width: 54, background: 'linear-gradient(90deg, rgba(23,32,57,0.28), transparent)'}} />
            <div style={{position: 'absolute', top: 0, bottom: 0, right: 0, width: 54, background: 'linear-gradient(-90deg, rgba(23,32,57,0.28), transparent)'}} />
            <Sheen progress={open} strength={0.3} />
          </div>
        </div>
      </AbsoluteFill>
    </Shell>
  );
};

/* 6 — Mug rotates, print wraps around */
export const MugsLoop: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames: d} = useVideoConfig();
  const t = frame / d;
  const bob = Math.sin(t * Math.PI * 2) * -8;
  const bandX = -((t * 320) % 320);
  const tile = (key: number) => (
    <div key={key} style={{width: 320, height: '100%', flexShrink: 0, position: 'relative', background: PAPER}}>
      <div style={{position: 'absolute', width: 150, height: 150, borderRadius: '50%', background: MAGENTA, top: 26, right: 24}} />
      <div style={{position: 'absolute', width: 96, height: 96, borderRadius: '50%', border: `13px solid ${GOLD}`, bottom: 22, left: 30}} />
      <div dir="rtl" style={{position: 'absolute', bottom: 34, right: 34, fontWeight: 700, fontSize: 34, color: NAVY, display: 'flex', alignItems: 'center', gap: 8}}>
        <span style={{width: 15, height: 15, borderRadius: '50%', background: GOLD, display: 'inline-block'}} />مطبعتي
      </div>
      <div style={{position: 'absolute', top: 44, left: 36, width: 110, height: 17, borderRadius: 99, background: NAVY}} />
      <div style={{position: 'absolute', top: 76, left: 36, width: 76, height: 13, borderRadius: 99, background: NAVY, opacity: 0.45}} />
    </div>
  );
  return (
    <Shell>
      <Shadow w={430} bottom={96} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
        <div style={{position: 'relative', width: 470, height: 380, marginTop: 56, transform: `translateY(${bob}px)`}}>
          {/* steam */}
          {[150, 235].map((x, i) => (
            <div key={i} style={{position: 'absolute', top: -74, left: x, width: 26, height: 74, borderRadius: 99, border: `7px solid rgba(23,32,57,${0.16 + 0.12 * Math.sin(t * Math.PI * 2 + i * 1.6)})`, borderBottom: 'none', borderLeftColor: 'transparent', borderRightColor: 'transparent', transform: `translateY(${Math.sin(t * Math.PI * 2 + i) * -6}px)`}} />
          ))}
          {/* handle */}
          <div style={{position: 'absolute', top: 74, right: -6, width: 128, height: 190, border: `30px solid ${NAVY}`, borderRadius: '50%', boxSizing: 'border-box'}} />
          {/* body */}
          <div style={{position: 'absolute', top: 0, left: 0, width: 380, height: 360, borderRadius: '26px 26px 64px 64px', overflow: 'hidden', background: PAPER, boxShadow: '0 28px 54px rgba(23,32,57,0.20)'}}>
            <div style={{position: 'absolute', top: 0, left: 0, right: 0, height: 34, background: '#e9ecf5', borderBottom: '3px solid rgba(23,32,57,0.08)', zIndex: 3}} />
            <div style={{display: 'flex', height: '100%', transform: `translateX(${bandX}px)`}}>{[0, 1, 2].map(tile)}</div>
            <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(23,32,57,0.20), transparent 22%, rgba(255,255,255,0.35) 46%, transparent 68%, rgba(23,32,57,0.24))', zIndex: 2}} />
          </div>
        </div>
      </AbsoluteFill>
    </Shell>
  );
};
