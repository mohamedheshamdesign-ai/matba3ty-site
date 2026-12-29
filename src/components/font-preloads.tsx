/** Font preloads (I-2): Arabic letters, then the numbers and English letters. Next metadata has no preload field and
 * no raw head element is allowed, so the links render here and React
 * hoists them into the document head. The manifest link comes from
 * rootMetadata.manifest in root-document.tsx. */
export function FontPreloads() {
  return (
    <>
      <link
        rel="preload"
        href="/fonts/arabic-bold.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/fonts/arabic-regular.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/fonts/latin-bold.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/fonts/latin-regular.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
    </>
  );
}
