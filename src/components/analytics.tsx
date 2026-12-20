"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { captureAttribution, clearLegacyAttribution, isPublicAnalyticsPathname } from "@/lib/attribution";

// Env-gated analytics slots (ANL-01): nothing loads unless the owner sets a
// real ID in the environment. No placeholder/fake IDs are ever shipped.
//   NEXT_PUBLIC_GTM_ID        GTM-XXXXXXX
//   NEXT_PUBLIC_GA4_ID        G-XXXXXXXXXX
//   NEXT_PUBLIC_META_PIXEL_ID numeric pixel id
const gtmId = process.env.NEXT_PUBLIC_GTM_ID;
const ga4Id = process.env.NEXT_PUBLIC_GA4_ID;
const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID;

const validGtm = gtmId && /^GTM-[A-Z0-9]+$/i.test(gtmId) ? gtmId : undefined;
const validGa4 = ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id) ? ga4Id : undefined;
const validPixel = pixelId && /^\d{5,20}$/.test(pixelId) ? pixelId : undefined;

export function Analytics({ enabled = true }: { enabled?: boolean }) {
  const pathname = usePathname();
  const publicContext = enabled && isPublicAnalyticsPathname(pathname);
  useEffect(() => {
    clearLegacyAttribution();
    if (publicContext) captureAttribution();
  }, [publicContext, pathname]);
  if (!publicContext) return null;
  return (
    <>
      {validGtm && (
        <Script id="gtm" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${validGtm}');`}
        </Script>
      )}
      {validGa4 && (
        <>
          <Script
            id="ga4-src"
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtag/js?id=${validGa4}`}
          />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${validGa4}');`}
          </Script>
        </>
      )}
      {validPixel && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${validPixel}');fbq('track','PageView');`}
        </Script>
      )}
    </>
  );
}
