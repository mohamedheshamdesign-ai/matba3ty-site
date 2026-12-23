import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Bg, FontLoader, GOLD, GREEN, INK_SOFT, MAGENTA, NAVY, PAPER, SampleArt, Sheen, Wordmark, clamp} from './shared';

// Generic scene player: scenes crossfade/slide, progress dots, step chip.
type Scene = {chip?: string; title: string; line?: string; visual: (local: number, fps: number) => React.ReactNode};

const Player: React.FC<{scenes: Scene[]}> = ({scenes}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames: d} = useVideoConfig();
  const per = d / scenes.length;
  const idx = Math.min(scenes.length - 1, Math.floor(frame / per));
  const local = frame - idx * per;
  const scene = scenes[idx];
  const enter = spring({frame: local, fps, config: {damping: 200, stiffness: 80}});
  const fadeIn = interpolate(local, [0, 12], [0, 1], clamp);
  const fadeOut = interpolate(local, [per - 12, per], [1, 0], clamp);
  const opacity = idx === scenes.length - 1 ? fadeIn : Math.min(fadeIn, fadeOut);
  return (
    <AbsoluteFill dir="rtl" style={{fontFamily: "'IBM Plex Sans Arabic', sans-serif"}}>
      <FontLoader />
      <Bg />
      <div style={{position: 'absolute', top: 36, insetInlineStart: 48, zIndex: 5}}><Wordmark size={38} /></div>
      <AbsoluteFill style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 70, padding: '70px 90px', boxSizing: 'border-box', opacity}}>
        <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 22, transform: `translateY(${(1 - enter) * 36}px)`}}>
          {scene.chip ? (
            <div style={{alignSelf: 'flex-start', background: NAVY, color: PAPER, fontWeight: 700, fontSize: 27, padding: '8px 28px', borderRadius: 99}}>{scene.chip}</div>
          ) : null}
          <div style={{fontWeight: 700, fontSize: 76, lineHeight: 1.25, color: NAVY}}>{scene.title}</div>
          {scene.line ? <div style={{fontSize: 38, lineHeight: 1.6, color: INK_SOFT}}>{scene.line}</div> : null}
          <div style={{width: 120, height: 10, borderRadius: 99, background: GOLD}} />
        </div>
        <div style={{width: 520, height: 460, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `translateY(${(1 - enter) * 50}px) scale(${0.94 + enter * 0.06})`}}>
          {scene.visual(local, fps)}
        </div>
      </AbsoluteFill>
      <div style={{position: 'absolute', bottom: 42, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 14, direction: 'ltr'}}>
        {scenes.map((_, i) => (
          <div key={i} style={{width: i === idx ? 44 : 16, height: 16, borderRadius: 99, background: i === idx ? MAGENTA : 'rgba(23,32,57,0.22)'}} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Card3 = (variant: number, rot = 0) => (
  <div style={{transform: `rotate(${rot}deg)`, borderRadius: 22, boxShadow: '0 30px 64px rgba(23,32,57,0.22)', overflow: 'hidden'}}>
    <SampleArt w={470} h={300} variant={variant} radius={22} />
  </div>
);

/* 1 — How to order */
export const ExplainerHowToOrder: React.FC = () => (
  <Player scenes={[
    {
      chip: 'الخطوة 1', title: 'اختار المنتج', line: 'كروت، فلاير، ستيكر وغيرها — كل منتج باختيارات بسيطة وواضحة.',
      visual: (l) => (
        <div style={{position: 'relative', width: 500, height: 380}}>
          <div style={{position: 'absolute', top: 10, right: 0, transform: `rotate(${-7 + Math.sin(l / 14) * 2}deg)`}}>{Card3(3)}</div>
          <div style={{position: 'absolute', top: 76, right: 26}}>{Card3(0)}</div>
        </div>
      ),
    },
    {
      chip: 'الخطوة 2', title: 'اختار المواصفات والكمية', line: 'والسعر يظهر قدامك على طول، من غير ما تستنى عرض سعر.',
      visual: (l, fps) => {
        const rows = [0.82, 0.6, 0.7];
        return (
          <div style={{width: 470, background: '#fff', borderRadius: 26, boxShadow: '0 30px 64px rgba(23,32,57,0.16)', padding: 38, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 26}}>
            {rows.map((w, i) => {
              const p = spring({frame: l - 8 - i * 10, fps, config: {damping: 200, stiffness: 90}});
              return (
                <div key={i} style={{display: 'flex', alignItems: 'center', gap: 18}}>
                  <div style={{width: 34, height: 34, borderRadius: '50%', background: i === 1 ? GOLD : MAGENTA, flexShrink: 0, transform: `scale(${p})`}} />
                  <div style={{height: 24, borderRadius: 99, background: 'rgba(23,32,57,0.16)', width: `${w * 100 * p}%`}} />
                </div>
              );
            })}
            <div style={{marginTop: 8, alignSelf: 'flex-start', background: MAGENTA, color: '#fff', fontWeight: 700, fontSize: 34, padding: '12px 40px', borderRadius: 99, opacity: interpolate(l, [40, 58], [0, 1], clamp)}}>السعر يظهر هنا</div>
          </div>
        );
      },
    },
    {
      chip: 'الخطوة 3', title: 'أكّد على واتساب', line: 'ابعت طلبك في رسالة واحدة، ونكمّل معاك على واتساب.',
      visual: (l, fps) => {
        const p = spring({frame: l - 6, fps, config: {damping: 160, stiffness: 90}});
        return (
          <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34}}>
            <div style={{width: 190, height: 190, borderRadius: '50%', background: GREEN, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${p})`, boxShadow: '0 28px 60px rgba(14,122,62,0.4)'}}>
              <div style={{width: 84, height: 84, borderRadius: '50%', border: '14px solid #fff', boxSizing: 'border-box', position: 'relative'}}>
                <div style={{position: 'absolute', bottom: -16, left: -8, width: 34, height: 34, background: '#fff', clipPath: 'polygon(0 0, 100% 100%, 0 100%)', transform: 'rotate(18deg)'}} />
              </div>
            </div>
            <div style={{background: GREEN, color: '#fff', fontWeight: 700, fontSize: 42, padding: '18px 58px', borderRadius: 99, opacity: interpolate(l, [26, 44], [0, 1], clamp)}}>أكّد على واتساب</div>
          </div>
        );
      },
    },
  ]} />
);

/* 2 — Prepare your file (generic print guidance only) */
export const ExplainerPrepareFile: React.FC = () => {
  const sheet = (inner: React.ReactNode) => (
    <div style={{width: 400, height: 440, background: '#fff', borderRadius: 18, boxShadow: '0 30px 64px rgba(23,32,57,0.18)', position: 'relative', overflow: 'hidden'}}>{inner}</div>
  );
  return (
    <Player scenes={[
      {
        title: 'جهّز ملفك للطباعة', line: 'أربع حاجات بسيطة تخلي نتيجتك أحسن ما يمكن.',
        visual: () => sheet(<div style={{position: 'absolute', inset: 0}}><SampleArt w={400} h={440} variant={1} radius={0} /></div>),
      },
      {
        chip: '1', title: 'مقاس صح', line: 'اعمل التصميم بالمقاس النهائي للمنتج من الأول.',
        visual: (l) => {
          const p = interpolate(l, [6, 40], [0, 1], clamp);
          return sheet(<>
            <div style={{position: 'absolute', inset: 44, border: `4px dashed ${MAGENTA}`, borderRadius: 8, opacity: p}} />
            <div style={{position: 'absolute', top: 16, left: 44, right: 44, height: 4, background: NAVY, transform: `scaleX(${p})`, transformOrigin: 'right'}} />
            <div style={{position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', width: 16, height: 16, borderRadius: '50%', background: GOLD, opacity: p}} />
            <div style={{position: 'absolute', inset: 90}}><SampleArt w={220} h={260} variant={0} radius={14} /></div>
          </>);
        },
      },
      {
        chip: '2', title: 'هوامش أمان', line: 'سيب مسافة أمان من الحواف، وخلّي النصوص المهمة جواها.',
        visual: (l) => {
          const p = interpolate(l, [6, 40], [0, 1], clamp);
          return sheet(<>
            <div style={{position: 'absolute', inset: 0, background: 'rgba(174,0,125,0.10)'}} />
            <div style={{position: 'absolute', inset: 52, background: '#fff', border: `4px solid ${MAGENTA}`, borderRadius: 10, opacity: p, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18}}>
              <div style={{width: 170, height: 26, borderRadius: 99, background: NAVY}} />
              <div style={{width: 120, height: 20, borderRadius: 99, background: NAVY, opacity: 0.45}} />
              <div style={{width: 64, height: 64, borderRadius: '50%', background: GOLD}} />
            </div>
          </>);
        },
      },
      {
        chip: '3', title: 'ألوان CMYK', line: 'حوّل الألوان لوضع الطباعة CMYK عشان تطلع زي ما شايفها.',
        visual: (l, fps) => {
          const cols = ['#00AEEF', MAGENTA, GOLD, NAVY];
          const labels = ['C', 'M', 'Y', 'K'];
          return (
            <div style={{display: 'flex', gap: 22}}>
              {cols.map((c, i) => {
                const p = spring({frame: l - 6 - i * 9, fps, config: {damping: 180, stiffness: 100}});
                return (
                  <div key={i} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, transform: `translateY(${(1 - p) * 60}px)`, opacity: p}}>
                    <div style={{width: 104, height: 300, borderRadius: 20, background: c, boxShadow: '0 22px 44px rgba(23,32,57,0.2)'}} />
                    <div style={{fontWeight: 700, fontSize: 40, color: NAVY, fontFamily: 'sans-serif'}}>{labels[i]}</div>
                  </div>
                );
              })}
            </div>
          );
        },
      },
      {
        chip: '4', title: 'PDF عالي الجودة', line: 'صدّر الملف PDF بجودة عالية، وابعتُه جاهز للطباعة.',
        visual: (l, fps) => {
          const p = spring({frame: l - 6, fps, config: {damping: 170, stiffness: 90}});
          return (
            <div style={{position: 'relative', transform: `scale(${0.85 + p * 0.15})`}}>
              {sheet(<>
                <div style={{position: 'absolute', inset: 0}}><SampleArt w={400} h={440} variant={0} radius={0} /></div>
                <div style={{position: 'absolute', bottom: 34, insetInlineStart: 34, background: MAGENTA, color: '#fff', fontWeight: 700, fontSize: 40, padding: '10px 36px', borderRadius: 14, fontFamily: 'sans-serif'}}>PDF</div>
              </>)}
              <div style={{position: 'absolute', top: -30, insetInlineEnd: -30, width: 92, height: 92, borderRadius: '50%', background: GREEN, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: interpolate(l, [34, 52], [0, 1], clamp), boxShadow: '0 18px 40px rgba(14,122,62,0.4)'}}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none"><path d="M4 12.5 L9.5 18 L20 6.5" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </div>
            </div>
          );
        },
      },
    ]} />
  );
};

/* 3 — Finishing: matte vs gloss vs soft touch */
export const ExplainerFinishing: React.FC = () => {
  const cardWithSheen = (strength: number, variant: number) => (l: number) => {
    const sweep = interpolate(l, [14, 78], [0, 1], clamp);
    return (
      <div style={{position: 'relative', borderRadius: 22, overflow: 'hidden', boxShadow: '0 30px 64px rgba(23,32,57,0.22)', transform: `rotateY(${Math.sin(l / 22) * 7}deg)`, transformStyle: 'preserve-3d'}}>
        <SampleArt w={470} h={300} variant={variant} radius={22} />
        <Sheen progress={sweep} strength={strength} />
      </div>
    );
  };
  return (
    <Player scenes={[
      {
        title: 'مطفي ولا لامع؟', line: 'التشطيب بيغيّر إحساس المنتج وشكله. دي الفروق ببساطة.',
        visual: (l) => (
          <div style={{position: 'relative', width: 500, height: 380, perspective: 1100}}>
            <div style={{position: 'absolute', top: 6, right: 0, transform: 'rotate(-6deg)'}}>{cardWithSheen(0.05, 3)(l)}</div>
            <div style={{position: 'absolute', top: 72, right: 24}}>{cardWithSheen(0.75, 0)(l)}</div>
          </div>
        ),
      },
      {chip: 'تشطيب', title: 'مطفي', line: 'لمعة هادية ومظهر أنيق، من غير انعكاس يشتّت العين.', visual: cardWithSheen(0.06, 1)},
      {chip: 'تشطيب', title: 'لامع', line: 'ألوان أزهى ولمعة واضحة تلفت النظر من أول مرة.', visual: cardWithSheen(0.85, 0)},
      {chip: 'تشطيب', title: 'سوفت تاتش', line: 'ملمس ناعم مخملي، ومظهر مطفي فخم في نفس الوقت.', visual: cardWithSheen(0.22, 2)},
    ]} />
  );
};
