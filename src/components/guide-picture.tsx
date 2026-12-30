import type { ReactNode } from "react";
import { versioned } from "@/lib/product-image";

const MEDIA = `${process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? ""}/shop/choices`;
type Shot = [file: string, name: string, alt: string];

/** Our own studio renders, the same ones the choices on a product show. */
function Shots({ shots, caption }: { shots: Shot[]; caption: string }) {
  return (
    <figure className="guide-picture">
      <div className="guide-shots">
        {shots.map(([file, name, alt]) => (
          <div key={file}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={versioned(`${MEDIA}/${file}.webp`)} alt={alt} width={480} height={320} decoding="async" />
            <span>{name}</span>
          </div>
        ))}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
function Drawing({ box, label, caption, children }: { box: string; label: string; caption: string; children: ReactNode }) {
  return (
    <figure className="guide-picture drawn">
      <svg viewBox={box} role="img" aria-label={label}>{children}</svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** Millimetres times four: the three rectangles are to scale. */
function CardSize() {
  const at = (width: number, height: number) => ({ x: 200 - width * 2, y: 122 - height * 2, width: width * 4, height: height * 4 });
  return (
    <Drawing box="0 0 400 292" label="كارت 90 في 50 ملي جوه ملف 96 في 56 ملي، ومساحة الكلام 84 في 44 ملي" caption="المستطيلات التلاتة بنسبتهم الحقيقية. الخط المقطّع هو مكان القص.">
      <rect {...at(96, 56)} className="g-bleed" />
      <rect {...at(90, 50)} className="g-paper" />
      <rect {...at(90, 50)} className="g-cut" />
      <rect {...at(84, 44)} className="g-safe" />
      <text x="200" y="116" textAnchor="middle" className="g-big">الكلام والشعار هنا</text>
      <text x="200" y="142" textAnchor="middle">84 × 44 مم</text>
      <g><rect x="272" y="256" width="18" height="18" rx="4" className="g-bleed" /><text x="262" y="270" direction="rtl" textAnchor="start">الملف 96 × 56 مم</text></g>
      <g><line x1="78" x2="102" y1="265" y2="265" className="g-cut" /><text x="70" y="270" direction="rtl" textAnchor="start">القص</text></g>
    </Drawing>
  );
}

/** One centimetre is seven units, all standing on one line. */
function FlyerSizes() {
  const sizes = [["A4", 21, 29.7], ["A5", 14.8, 21], ["DL", 9.9, 21], ["A6", 10.5, 14.8]] as const, unit = 7, floor = 224;
  return (
    <Drawing box="0 0 506 262" label="مقاسات A4 وA5 وDL وA6 جنب بعض بنسبتها الحقيقية" caption="المقاسات بالسنتي، ومرسومة بنسبتها الحقيقية جنب بعض.">
      <line x1="6" x2="500" y1={floor} y2={floor} className="g-line" />
      {sizes.map(([name, width, height], index) => {
        const x = 20 + sizes.slice(0, index).reduce((sum, size) => sum + size[1] * unit + 26, 0), middle = x + (width * unit) / 2;
        return (
          <g key={name}>
            <rect x={x} y={floor - height * unit} width={width * unit} height={height * unit} rx="3" className={name === "A5" ? "g-main" : "g-sheet"} />
            <text x={middle} y={floor - (height * unit) / 2 + 7} textAnchor="middle" className={name === "A5" ? "g-big g-light" : "g-big"}>{name}</text>
            <text x={middle} y={floor + 24} textAnchor="middle" direction="ltr">{width} × {height}</text>
          </g>
        );
      })}
    </Drawing>
  );
}

/** The same page twice after the cut moved a little. */
function Bleed() {
  const page = (x: number, good: boolean) => (
    <g>
      <rect x={x} y="22" width="150" height="190" rx="2" className="g-paper" />
      <rect x={good ? x : x + 9} y={good ? 22 : 31} width={good ? 150 : 141} height={good ? 190 : 181} className="g-main" />
      <rect x={x + 32} y="62" width="86" height="12" rx="6" className="g-on" /><rect x={x + 47} y="86" width="56" height="8" rx="4" className="g-on" /><rect x={x + 47} y="102" width="56" height="8" rx="4" className="g-on" />
      <rect x={x} y="22" width="150" height="190" rx="2" className="g-edge" />
      <text x={x + 75} y="242" textAnchor="middle" className="g-big">{good ? "مع زيادة القص" : "من غير زيادة"}</text>
      <text x={x + 75} y="264" textAnchor="middle">{good ? "اللون لحد الحرف" : "خط أبيض على الحرف"}</text>
    </g>
  );
  return (
    <Drawing box="0 0 400 278" label="صفحتين بعد القص: واحدة لونها واصل للحرف، والتانية ظاهر فيها خط أبيض" caption="ده اللي بيحصل لو القص اتحرك جزء من المليمتر.">
      {page(224, true)}{page(26, false)}
    </Drawing>
  );
}

/** A letter's height grows with the distance it is read from. */
function BannerLetters() {
  const steps = [["3 متر", 1, "1 سم"], ["10 متر", 3.5, "3.5 سم"], ["30 متر", 10, "10 سم"]] as const, floor = 178, unit = 13;
  return (
    <Drawing box="0 0 420 246" label="ارتفاع الحرف: 1 سم من 3 متر، و3.5 سم من 10 متر، و10 سم من 30 متر" caption="كل ما الناس أبعد، الحرف لازم يكبر. الارتفاعات بنسبتها الحقيقية لبعض.">
      <line x1="10" x2="410" y1={floor} y2={floor} className="g-line" />
      {steps.map(([distance, height, name], index) => {
        const middle = 350 - index * 140, tall = height * unit;
        return (
          <g key={distance}>
            <rect x={middle - tall * 0.13} y={floor - tall} width={tall * 0.26} height={tall} rx={tall * 0.05} className="g-main" />
            <text x={middle} y={floor - tall - 12} textAnchor="middle" className="g-big">{name}</text>
            <text x={middle} y={floor + 28} textAnchor="middle">من بعد</text>
            <text x={middle} y={floor + 50} textAnchor="middle" className="g-big">{distance}</text>
          </g>
        );
      })}
    </Drawing>
  );
}

/** The shape of the two costs only. There are no numbers on purpose. */
function DigitalOffset() {
  return (
    <Drawing box="0 0 420 262" label="سعر الواحدة: الديجيتال شبه ثابت، والأوفست بيبدأ أعلى وبيقل مع الكمية" caption="رسمة توضيحية للفكرة، مش أسعار.">
      <path d="M392 24V204H30" className="g-line" />
      <path d="M380 108C280 116 170 120 42 122" className="g-curve" />
      <path d="M372 34C340 128 230 164 42 178" className="g-curve g-alt" />
      <text x="96" y="110" textAnchor="middle" className="g-big">ديجيتال</text>
      <text x="96" y="198" textAnchor="middle" className="g-big">أوفست</text>
      <text x="336" y="232" textAnchor="middle">كمية قليلة</text>
      <text x="80" y="232" textAnchor="middle">كمية كبيرة</text>
      <text x="384" y="16" textAnchor="start" direction="rtl">سعر الواحدة</text>
    </Drawing>
  );
}

const pictures: Record<string, () => ReactNode> = {
  "business-card-size": CardSize, "flyer-size": FlyerSizes, "print-ready-file": Bleed, "banner-design": BannerLetters, "digital-or-offset": DigitalOffset,
  "matte-or-gloss-lamination": () => <Shots caption="نفس الكارت تحت نفس الإضاءة. الصور من تصميمنا للتوضيح." shots={[
    ["lamination-matte", "مط", "كارت بسيلوفان مط، سطحه هادي من غير لمعة"], ["lamination-gloss", "لامع", "نفس الكارت بسيلوفان لامع، والشباك منعكس عليه"], ["lamination-none", "من غير", "نفس الكارت من غير سيلوفان"]]} />,
  "paper-weight": () => <Shots caption="رزمتين الورق بنسبة سُمكهم الحقيقية، والكروت متصوّرة من قريب. الصور من تصميمنا للتوضيح." shots={[
    ["paper-80", "80 جرام", "رزمة ورق 80 جرام، الورقة رفيعة وبتتني بسهولة"], ["paper-150", "150 جرام", "رزمة ورق 150 جرام، الورقة أتقل"], ["card-paper-300", "300 جرام", "كروت 300 جرام فوق بعض جنب قلم رصاص"]]} />,
  "paper-or-vinyl-stickers": () => <Shots caption="نفس الاستيكر على الخامتين. الصور من تصميمنا للتوضيح." shots={[
    ["sticker-paper", "ورق", "استيكر ورق طرفه مرفوع"], ["sticker-vinyl", "فينيل", "نفس الاستيكر فينيل، سطحه بيلمع خفيف"]]} />,
};
export const hasGuidePicture = (slug: string) => Object.hasOwn(pictures, slug);
export const GuidePicture = ({ slug }: { slug: string }) => hasGuidePicture(slug) ? pictures[slug]() : null;
