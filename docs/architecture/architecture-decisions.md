# Architecture decisions

## One storefront and an installable web app

The existing Next.js routes, guest checkout, private storage and versioned APIs are suitable for an installable first release. Keep URLs stable across browser and app. Use the browser manifest, standalone display, brand icons, tracker and quotation shortcuts, install guidance and a small offline fallback. Follow the [Next.js PWA guide](https://nextjs.org/docs/app/guides/progressive-web-apps), [MDN recommendations](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Best_practices) and [Web Vitals guidance](https://web.dev/articles/vitals).

| Option | Reuse and experience | Operations and migration | Decision trigger |
|---|---|---|---|
| PWA | Existing pages and APIs, native picker, URLs and updates. Installation varies by browser | Lowest ongoing overhead. Requires HTTPS outside loopback, careful cache policy and device tests | First stage for mobile and desktop |
| Capacitor | Web UI with native plugins. Server rendering still needs a hosted backend and a navigation plan | Separate signing, app review, plugin maintenance, auth and file handling tests | Consider for an evidenced need for store distribution or native plugins |
| React Native / Expo | Reuse API models and business rules. Native screens and controls require separate implementation | Highest maintenance of these options. Separate navigation, permissions, offline state, updates and cross-platform QA | Consider after repeat usage justifies a dedicated device workflow |
| Android Trusted Web Activity | Android store entry for a verified web origin. Keeps the browser implementation | Domain association, Android packaging and store compliance. No iOS distribution | Consider for Android-only discovery if the PWA succeeds |

The service worker caches only a public offline document, two fonts and two icons. All other navigations use the network. No background posting, API cache, payment queue or artwork storage in Cache Storage. Browser cart metadata persists separately. Treat shared devices as shared access to that guest session. On iOS an installed app may get a separate session, so save the private code. Notifications remain in tracking until the business selects a channel, message wording, permissions and opt-out process. No push permission is requested.

## Commercial data

Keep the supplied calculator and package rules. `active` enables the selling path. `inquiries` allows a closed product to collect a brief. The shop-wide verification gate remains in force. Imported products in a new installation are inquiries with blank costs. Existing installations use a conservative false default and need owner review. Never backfill production implicitly.

Store quotations as an optional collection on the revisioned document so existing records remain readable. This reuses atomic updates to attach files, save offers and append audit events. Reassess document size, conflicts and response latency as volume grows. Move to separate transactional records when measured demand justifies it. Never perform external messaging or payments inside retried writes.

## Tools and dependencies

Reviewed the installed Next guides and available frontend design, React, accessibility and Playwright guidance. Existing project tooling covers browser journeys and type checks. No global packages or third-party skills were added. Reviewed npm metadata and installed locally with lifecycle scripts disabled. PDF.js (`pdfjs-dist` 6.5.438) loads on demand with a same-origin worker. The viewer renders the selected page, cancels superseded renders and measures that page only. A byte signature cannot provide dimensions. Keep previews advisory and limit decoded image size. `axe-core` 4.14.1 is an explicit development dependency for browser checks. Prettier 3.10.3 formats edited source locally. No runtime UI framework change.
