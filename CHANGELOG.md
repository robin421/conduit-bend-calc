# Changelog

## [2.0.0] - 2026-12-05

### All-New Field Workbench UI & One-Handed Jobsite UX (T93–T95)
- **Launch-Direct Bending Workbench**: Opens straight into the last used bend calculator instead of a 10-card menu, with always-visible dual-view CAD bend diagrams (`BendDiagram` + `BendGuide`), compact 6-angle feasibility bar, and 4-tab bottom navigation (`Bend`, `Reference`, `History`, `Settings`).
- **One-Handed Jobsite UX**: Added built-in 1/16" tape-measure fraction keypad (`FractionKeypadSheet`), top global bender switcher pill & sheet (`BenderQuickSheet`), and high-contrast light/dark field themes aligned to `#0F2B46` / `#F4C317`.
- **Usage-Guided Bend Tab Ordering**: Track local bend usage frequency, surface a non-jarring single-line reorder suggestion when a back-half bend outranks front tabs (14-day cooldown, max 2 dismissals), and provide a manual `Customize Bend Tabs` sheet (`↑`/`↓`/Pin to #1/Sort by usage/Reset).
- **Refined Icon, Splash & Animated Bottom Bar**: Upgraded app icon and 5-density Android launcher/splash assets via vector CAD pipeline (`scripts/generate-app-icons.py`) and replaced the bottom tab bar with a 60fps `AnimatedTabBar` (`useNativeDriver: true` + Reduce Motion fallback).
- **Analytics & In-App Review Fixes**: Restored native Android In-App Review coordination with modal-sheet guard, eliminated cold-start ghost `CalcHome` screen views, normalized `result_copied` tool names, and added 8 low-cardinality zero-PII UX telemetry events.

## [1.12.0] - 2026-11-24

### Complete Native Spanish (`es`) Localization (T40)
- Localize all remaining native calculator screens in Spanish: Conduit Fill, Wire Size, Voltage Drop, Quick Reference (Lookup), 4-Point Saddle, 3-Point Saddle mark instructions, Rolling Offset, and Kicked 90°.
- Localize shared interactive components across all bend screens: Bender Setup picker (`BenderPicker`), bend diagram toggle (`BendGuide`), bend feasibility panel (`FeasibilityPanel`), and calibration feedback (`ExpectedActualFeedback`).
- Maintain consistent trade Spanish terminology (`conducto`, `doblador`, `recogida`, `contracción`) with 100% EN/ES dictionary key parity.

### Analytics & Release
- Keep production analytics telemetry clean and bump release version to `1.12.0` (`versionCode: 12`).

## v1.11.0 — Paywall Conversion, Amplitude Telemetry & Native Spanish Localization (T19–T21)

### Analytics & Paywall Conversion (T19)
- Add whitelisted Amplitude `user_properties` (`is_pro`, `unit_system`, `app_lang`) and paywall diagnostic properties (`sku_status`, `price_loaded`, `unit_mode`, `dismiss_method`, `product_id`).
- Fix missing `pro_paywall_dismissed` on Android back navigation via `beforeRemove` listener with single-fire deduplication.
- Add `pro_paywall_sku_loaded`, `pro_buy_tapped`, `pro_retry_tapped`, `pro_entitlement_granted`, and `history_reused` events.
- Expand the contextual `ExamplePreview` comparison card on the Pro paywall by default so users immediately see standard vs. measured take-up savings.

### Native Spanish Localization & Unit UX (T20)
- Auto-detect device language (`es*` → Spanish) with `AsyncStorage` persistence and an `EN | ES` switcher on Home.
- Localize core flows in Spanish (Home, Pro Paywall, Bottom Tabs & Stack headers, History, and the top 4 calculators: Offset, 90° Stub, 3-Point Saddle, 4-Point Saddle).
- Add locale-aware initial default unit (`metric` for metric locales, `fractional` for US/imperial locales) without overwriting existing user preferences.
- Add compact in-calculator `Frac | Dec | mm` quick unit toggle across the top 4 bending calculators.

## Unreleased — Subtle press feedback (T86)

- Reduce white press feedback opacity from 8% to 4%, including history header actions.
- Keep card and row text readable during presses by reducing non-Android opacity changes to 4%.

## Unreleased — App icon and navy/yellow theme (T85)

- Replace the WattFlow header wordmark with the actual app icon and Conduit Bend Calc.
- Align light/dark navigation, surfaces, controls, results and launch colors with the existing navy/yellow app icon.
- Preserve white press feedback and use contrast-safe navy text on yellow buttons, with darker gold text/focus indicators on light surfaces.

## Unreleased — Refined Pro page (T84)

- Keep the product name Conduit Bend Calc in navigation and app identity.
- Lead with three clear benefits; fold examples behind a preview control and replace oversized scene buttons with compact text navigation.
- Compact the purchase area, hide calculator tabs during the offer, and restore navigation when leaving. Support scrolling actions on short screens or larger font settings.
- Preserve all existing purchase, pending, restore and continuation behavior.

## Unreleased — Correct Play application identity (T83)

- Restore the registered Play applicationId com.robin421.conduitbendcalc. Read Fastlane upload identity from app.json and correct generated store links.
- Reject mismatched Firebase Android clients during build injection rather than producing a package with an unrelated configuration.
- Preserve the existing payment flow; local debug signing requires a matching package and a Google Play license-test account for purchase testing.

## Unreleased — Feedback tickets (T82)

- Add the pinned feedback-hub Git submodule and initialize submodules in CI.
- Add shared Send feedback entries on Home and Reference, opening the hosted form with product routing, app version, OS and language.
- Explain public ticket visibility and provide retry feedback when the browser cannot open. Keep calculator inputs and private records out of feedback URLs.

## Unreleased — Rating and contextual Pro flow (T80)

- Request Android reviews after meaningful use on an idle home screen; add visible, direct store rating entries.
- Preview calibration, bend options and history/export before the one-time Pro purchase, with local pricing, FAQ and clear recovery states.
- Continue the original task explicitly after purchase or restore; preserve pending task categories across restarts.
- Harden transaction acknowledgment, pending ownership checks and concurrent task handling. Reuse existing Firebase/GA for categorical funnel events.
- Correct the shared Google Play destination to the existing listing; native release configuration alignment and real Play validation remain outstanding.

## Unreleased — Field workflow and readable press states (T79)

- Show bend results and risk warnings before optional, collapsed diagrams in all six bending calculators.
- Group home tools by task, add Continue last calculation, and consolidate calibration into one entry.
- Restore history units and bender material once; flush completed calculations when leaving and serialize history writes.
- Use white selected-control text and white press feedback, with contrast-safe orange control surfaces in both themes.
- Describe the actual 20-bend history limit and calibration preparation before purchase; preserve upstream in-app review support on Expo SDK 53.

## v1.10.1 — Material 3 Android UI Polish & 16 KB Page Verification (T76-T77)

### Android UI/UX Refinements (Material 3)
- Navigation: Standard 80dp Material 3 bottom navigation bar with active accent pill indicator.
- Inputs: 2dp active focus borders, high-contrast cursor and selection colors, and stateful focus tracking on Imperial and Decimal input fields.
- Cards & Hierarchy: Standardized Card containers across all electrician and conduit calculators (Fill, Voltage Drop, Wire Size).
- Borders: Crisp 1dp contour borders on Android for elevated contrast and readability.

### Fastlane & Distribution
- Fixed Fastlane bundle resolution to extract numerical version codes (`vc(\d+)`) reliably.
- Verified 16 KB memory page size compliance across all native `.so` libraries.

### Version
- `versionName` 1.10.1, `versionCode` 10.

## v1.10.0 — Electrician Calculators: Conduit Fill, Voltage Drop, Wire Size (T74)

### New Offline Calculators
- **Conduit Fill**: NEC Ch. 9 Tables 1/4/5, EMT/IMC/RMC/PVC 40, THHN/THWN-2, 53%/31%/40% fill limits with Note 7 rounding; optional wire count displays fill percentage and compliance.
- **Voltage Drop**: NEC Ch. 9 Table 8 DC resistance at 75°C, single-phase and three-phase, copper and aluminum; recommends the smallest conductor size within 3% or 5%.
- **Wire Size (Ampacity)**: NEC Table 310.16 (60°C/75°C/90°C), 125% continuous load factor, 110.14(C) termination temperature column, and 240.4(D) small-conductor overcurrent limits.

### Version
- `versionName` 1.10.0, `versionCode` 9.

## v1.9.1 — Material 3 Android UI optimization (T73)

### Android UI/UX Refinements (Material 3)
- Cards & Surfaces: Subtle tonal elevation, rounded-2xl geometry, polished padding.
- Interactive controls: Material 3 state layers, ripple feedback on touchable elements, enhanced touch targets (>= 48dp).
- Typography & Layout: Tabular numerics preserved, clearer visual hierarchy between primary calculation inputs and contextual reference cards.
- Status bars & headers: Seamless Android 15 edge-to-edge alignment with brand color theming.

### Version
- `versionName` 1.9.1, `versionCode` 8.

## v1.9.0 — Android 16 KB page size support

Google Play requires every new app bundle targeting Android 15+ to support
16 KB memory page sizes. The previous build used Expo SDK 52 / React Native
0.76, whose native libraries are only 4 KB aligned.

### Toolchain
- Upgraded Expo SDK 52 → 53 (`expo` 53.0.27, React Native 0.79.6, React 19.0.0).
  React Native 0.77+ is the first release with 16 KB page size support.
- Aligned native modules with SDK 53: `expo-asset`, `expo-build-properties`,
  `expo-status-bar`, `expo-updates`, `react-native-screens`,
  `react-native-safe-area-context`, `react-native-svg`, AsyncStorage, and
  `react-native-web`.
- `react-native-iap` 12.16.4 and the Billing 8.0.0 source patch are unchanged;
  `@react-native-firebase` stays on 21.6.1 (Firebase BoM 33.5.1, which includes
  the 16 KB-aligned Crashlytics NDK).
- Android packaging keeps `useLegacyPackaging=false`, so native libraries are
  stored uncompressed for page alignment.

### Android edge-to-edge
- Status bar is opaque with the brand color; native headers no longer overlap it
  on targetSdk 36.
- SEO tool pages add the top safe-area inset on native.

### Version
- `versionName` 1.9.0, `versionCode` 7 (production builds also auto-increment
  the remote version code).

## v1.8.0 — Spanish (es) UI + SEO + mobile spacing (T66)

### Hamburger glyph fix
- `wattflowBrandBar.tsx` rendered the literal text `U2630` because the JSX text
  `\u2630` is not a JS string escape. It now renders the real `☰` glyph, so
  `grep '\\u2630' src` is clean.

### i18n (en + es), no new dependencies
- `src/i18n/`: `lang.ts` (pure resolve/persist/URL helpers), `dictionaries.ts`
  (keyed strings; `es` is `Record<TranslationKey, string>` so a missing key fails
  `tsc`), `store.ts` (module store + localStorage + URL/head side effects),
  `useI18n.ts` (`useSyncExternalStore` hook), `index.ts` (barrel).
- Precedence `?lang=es` > localStorage (`bendcalc:lang:v1`) > `en`. Choosing a
  language persists it and rewrites `?lang=` with `history.replaceState`.
- EN / ES switcher in the SEO footer; all core UI translated (nav, drawer, unit
  toggle, buttons, result labels, input placeholders/errors, tables, FAQ) using
  field terminology: desplazamiento / conducto / ángulo de doblado / distancia
  entre marcas / contracción / subida de 90° / recogida.
- `toolPages.ts` carries per-page `es` copy (title ≤60, description ≤160, h1,
  tagline, FAQ) next to the English baseline; `getSeoToolPageCopy(page, lang)` is
  the single accessor. Long-form explainer prose stays English for a later batch.
- `seoHead.ts` rewrites title/description/canonical/og/twitter/hreflang at
  runtime; static shells emit `hreflang` en/es/x-default, and the es canonical is
  `?lang=es`.

### Mobile spacing (8pt grid)
- SEO page / workspace / card / result gaps moved to 16–32pt, labels and result
  rows breathe, body line-height 24→26. The result card still enters the ~700pt
  first screen at 390×844; per-screen height notes were updated.

### Verification
- New `src/i18n/i18n.test.ts` and `src/lib/seoHead.test.ts`; `toolPages.test.ts`
  gained es length/keyword/JSON-LD assertions. `typecheck` ✓, `test` 298 ✓,
  `web:export` ✓, entry bundle Brotli 183.9 KB (<200 KB), `__loadBundleAsync`
  setter present.

## v1.7.5 — Mobile calculator drawer navigation (T65)

### Responsive calculator navigation (SEO tool pages)
- **Mobile (<600pt):** the horizontally scrollable switcher is gone; the brand
  bar now shows a hamburger (☰) that opens a left drawer listing all
  calculators in order — Offset / 4-Point Saddle / Shrink / 90° Stub / All
  calculators. The current page is highlighted in electric orange (3pt accent
  bar + accent text + light card background). Menu items are ≥48pt; the panel
  is 280pt wide, capped at 85% of the viewport.
- **Desktop (≥600pt):** the existing horizontal switcher is unchanged.
- Drawer details: `rgba(0,0,0,0.5)` scrim (tap to close), 300ms ease-out
  `translateX` slide, WattFlow brand + `✕` in the header, tap-outside / `✕` /
  **ESC** (web) to close, background scroll locked while open. No shadow or
  gradient; the panel/content divider is a 1px `#E5E7EB` border.
- Web keeps real `<a href>` links for every non-current item (crawlable
  internal link graph); native uses `navigate`. URL structure and calculator
  logic are untouched.
- Breakpoint + drawer geometry are pure functions in `src/seo/calculatorNav.ts`
  (`isMobileNavViewport`, `drawerWidthForViewport`, `DRAWER_ANIMATION_MS`),
  asserted in `calculatorNav.test.ts`.

### First-screen budget
- Mobile brand chrome drops from ≈132pt to ≈90pt (no switcher row); the
  per-screen height notes in the four tool screens were updated accordingly.

## v1.7.4 — WattFlow brand unification + information hierarchy (T64)

### Brand chrome (home + the 4 SEO tool pages)
- New `src/seo/brand.ts` is the single source for the brand name `WattFlow`,
  the `⚡` glyph, product name `Conduit Bend Calc`, the footer line
  `Built by WattFlow for field crews.`, the electric-orange brand color and the
  ` | WattFlow` title suffix (`withBrandTitle`, idempotent).
- New `WattFlowBrandBar` (`⚡ WattFlow | Conduit Bend Calc`) is rendered as
  content on every SEO tool page and as the native-stack `headerTitle` for the
  home screen (`calcStack.tsx`), so both share the same brand elements. The
  previous `BendCalc` home header title is gone.
- Every SEO page now has a horizontally scrollable calculator switcher
  (`CalculatorSwitcher`) driven by `src/seo/calculatorNav.ts` (single source:
  paths/screens come from `toolPages.ts` + `seoRoutes.ts`). Narrow screens
  scroll; ≥600pt they wrap. The active tool gets an orange underline + orange
  text; the rest are grey. Web renders real `<a href>` links (crawlable +
  unit selection preserved through the shared `unitStore`).
- `<title>` suffix unified: `Conduit Offset Calculator — Spacing & Shrink |
  WattFlow`, all four now ≤ 60 chars; home title and `og:site_name`/`WattFlow`
  updated in `gen-seo-tool-shells.ts` and `inject-web-seo.py`.

### Information hierarchy (L1–L4)
- **L1** input + result now live inside one `SeoWorkspace` block (white panel,
  hairline border); the result card is the page anchor with a **40pt** white
  number on charcoal.
- **L2** unit toggle / angle or size presets / recent history stay right under
  L1; the redundant `Bend angle` / `Conduit size` text labels were removed (the
  chips carry their own hints + `accessibilityLabel`s).
- **L3** explanation paragraphs and multiplier/take-up charts moved below the
  result into `SeoCollapsibleSection`: light-grey background, smaller grey
  heading, **collapsed by default**.
- **L4** FAQ is a grey accordion with 14pt grey questions and grey 14pt answers.
- Decorative text removed; separators use the lightest border token.
- First-screen (390px) budget re-documented in each screen file: brand chrome
  ≈132pt + workspace ≈506–554pt ≈ **646–694pt**, under the ~700pt Safari
  viewport; L3/L4 never appear above the fold.

### Tests
- `src/seo/brand.test.ts` (constants, `withBrandTitle` idempotence, branded
  titles ≤ 60) and `src/seo/calculatorNav.test.ts` (switcher covers the four
  tools + home, paths/screens match the single source). 274 tests pass.

> Scope note: the switcher intentionally lists only routes that exist in the
> frozen URL structure (the four interactive tools + `All calculators` → `/`).
> Kick / Rolling / native-only calculators are reachable through home; no new
> URLs were added (brief III).

## v1.7.3 — Mobile hard metrics + field-use conveniences on the SEO tool pages

### First-screen (390px) golden path
- The 4 tool pages (`/offset`, `/4-point-saddle`, `/shrink`, `/stub-up`) now
  show **input → Calculate → result** without scrolling: compact spacing
  (`SeoPage` 12pt padding/gap), 24pt h1, 48pt unit toggle/inputs, a single
  row of angle buttons (30°/45° as larger presets), an explicit orange
  **Calculate** button, and a compact result card (32pt headline, merged mark
  rows). The offset page's optional start position is collapsed by default.
  Layout math is documented at the top of each screen file.
- `SeoCalcLayout` switches input/result to two columns in landscape
  (`width ≥ 600 && width > height`) so the calculator does not cram.
- Every interactive element is ≥ 48pt (input, unit segments, angle chips,
  size presets, history rows, copy, FAQ questions, Calculate).
- `ImperialInput` now sets `inputMode` (`numeric` for metric, `decimal` for
  fractional/decimal inches) so phones raise a number pad, not a full keyboard.

### Field-use conveniences
- **Angle / size presets** — `SeoQuickPreset` config (`// v2: preset 接口`)
  drives one-tap 30°/45° angle buttons and the EMT size presets; no dropdown.
- **Recent calculations** — `src/lib/seoHistory.ts` keeps the last 5 per tool
  (AsyncStorage ⇒ localStorage on web, injectable for tests). One tap refills
  every input and re-runs the calculation.
- **Copy result** — `src/lib/copyResult.ts` builds a natural sentence per tool;
  `SeoCopyButton` copies it (`navigator.clipboard` → execCommand → RN
  Clipboard, no new deps) and shows a 2s `aria-live` toast.
- **New GA4 events** — `preset_apply`, `copy_result`, `history_refill`.

### First-screen performance (code splitting)
- Web now lazy-loads `RootTabs` and each tool screen via platform-specific
  `src/navigation/rootStack.web.tsx` (`React.lazy` + Metro async chunks) and
  moves Pro IAP init behind `src/lib/proInit.web.ts` (no-op), so
  `react-native-svg` / `react-native-iap` / the internal calculator screens no
  longer load on the SEO pages.
- Brotli transfer for a tool page: entry ~175KB + screen chunk ~2KB < 200KB
  (was a single ~275KB bundle). Chunks are served by Cloudflare Pages with br.

### Offline
- `src/lib/serviceWorker.ts` registers `/sw.js` on Web (HTTPS/localhost only).
  `scripts/inject-web-seo.py` writes `sw.js` with an **entry-only precache**
  (`/`, `/index.html`, the hashed entry bundle); split chunks are cache-first
  with runtime fill; navigations are network-first with a cached shell fallback.

### Extensibility
- `// v2: preset 接口` and `// v2: 示意图插槽` markers are in place; every
  result card reserves a diagram slot (`SeoResultCard` `diagram` prop).

## v1.7.2 — Electrician tool-brand theme + GA4 on the SEO tool pages

### UI redesign (light + dark)
- New palette in `src/theme.ts`: charcoal `#1A1A1A` primary, electric
  orange `#FF6B00` accent, `#F8F9FA` cards, `#1A1A1A` / `#6B7280` text,
  `#16A34A` success, `#DC2626` error, `#E5E7EB` border. The former navy
  and warning-gold are fully removed (adaptive icon background too).
- Dark mode adjusted: elevated charcoal `#2E2E2E` surface, lighter orange
  `#FF8533`, otherwise unchanged neutral greys.
- Derived accessibility tokens to keep WCAG AA on every surface:
  `primaryText` (dark-mode text/icon) and `accentText` (`#C2410C` on light
  backgrounds where `#FF6B00` text would only reach ~2.9:1).
- The 4 SEO tool pages and the home screen pick the new palette up through
  `theme.ts`; no per-screen hardcoded colors were added.

### GA4 coverage on the new tool pages
- `src/lib/analytics.ts`: adds `trackSeoToolCalculate` (`calculate`),
  `trackSeoToolUnitChange` (`unit_change` with `from`/`to`/`tool_name`),
  `trackSeoToolFaqExpand` (`faq_expand`) and `trackInternalLinkClick`
  (`internal_link_click`), all guarded by the existing no-throw `trackEvent`.
- Each of `/offset`, `/4-point-saddle`, `/shrink`, `/stub-up` now calls
  `useCalculatorAnalytics` (open + completed) and
  `useSeoToolCalculateAnalytics` (valid-result signature → `calculate`).
- FAQ is now an accordion; expanding a question fires `faq_expand`. The
  unit toggle fires `unit_change`. The "More free tools" links fire
  `internal_link_click` with `from`/`to`.
- Measurement ID stays build-time only: `G-Z6L51MPY1J` is injected by
  `scripts/inject-web-seo.py` (never hardcoded). The injector now also
  back-fills the gtag snippet into the 4 SPA tool shells so `/offset` etc.
  load GA4 regardless of the shell/inject build order.

## v1.7.1 — SEO tool pages (P0, web)

Four standalone, interactive SEO tool pages at `bendcalc.wattflow.net`,
built with the existing React Native + Expo web stack (no new UI deps beyond
Expo's required web packages).

### Routes
- `/offset` — conduit offset calculator (rise + angle → mark spacing, shrink,
  both mark locations).
- `/4-point-saddle` — 4-point saddle (height + width + angle → all four marks,
  total span, total shrink).
- `/shrink` — shrink calculator with offset / 4-point saddle mode.
- `/stub-up` — 90° stub-up (target height + EMT size → mark location + take-up
  chart).

### Implementation
- Root native-stack (`src/navigation/rootStack.tsx`) adds the four screens
  above `RootTabs`; web-only `linking` config (`src/navigation/rootLinking.ts`)
  parses the URL. Native behavior is unchanged (linking is disabled off web).
- Screen + content are one source of truth (`src/seo/toolPages.ts`), reused by
  `scripts/gen-seo-tool-shells.ts` to stamp per-route static HTML shells
  (`dist/<slug>/index.html`) with independent title/description/canonical,
  Open Graph/Twitter tags, and `WebApplication` + `FAQPage` JSON-LD.
- Design follows `theme.ts` / `DESIGN.md`: 8pt radius, no shadow/gradient,
  40pt tabular-nums navy result card, min 44–56pt touch targets. All math uses
  `src/constants.ts` and the existing calculators; inputs validate via the
  shared `ImperialInput` (fraction / decimal / metric).
- The fixed download banner is hidden on these four routes (MVP: validate
  organic traffic first, no "Get the App" pitch).
- Sitemap (`scripts/inject-web-seo.py`) now lists the four new URLs.

### Build pipeline (web deploy)
```
npm run web:export
node scripts/gen-seo-tool-shells.ts dist https://bendcalc.wattflow.net
python3 scripts/inject-web-seo.py dist https://bendcalc.wattflow.net [--ga4-id G-XXXX]
python3 scripts/gen-seo-pages.py  dist https://bendcalc.wattflow.net
```
## v1.6.1 — In-App Review after successful bends

- Play In-App Review (`expo-store-review`) after 3 successful free-core calcs,
  with install ≥3 days and ≤1 request / 90 days. Impossible bends do not count.
- No star pre-prompt; home screen keeps a manual “Rate on Google Play” link.
- Regression test: Offset / Stub / Saddles / Rolling / Kicked90 stay Free; only
  custom bender create is Pro-gated.


## v1.6.0 — Free/Pro value redefinition

Free = a fast professional conduit bending calculator. Pro = a bending assistant
calibrated to the tool actually in your hand.

### P0-1 Free/Pro repartition + Metric
- All six bend types, fraction I/O, bend marks, shrink/multiplier, standard
  deducts, base diagrams and offline calculation are now Free. The only
  calculator paywall trigger on the home screen was removed.
- Basic Metric support: unit switch (Inches / Metric) persisted locally, mm/cm/m
  input parsing, mm result display; all math still runs in inches.
- Removed unused legacy `src/calculators/stub/stub.ts`; engine regression tests
  retained.

### P0-2 BenderProfile (multi-profile)
- New `BenderProfile` model: id, name, brand, model, conduitType, conduitSize,
  nominalDeduct, actualDeduct, bendRadius, gain, calibrationOffset,
  calibrationDate, source (`standard` | `custom` | `calibrated`).
- Built-in Standard presets (Free) plus multiple user "My Bender" profiles (Pro),
  stored in AsyncStorage (`bendcalc:bender-profiles:v1`). Selecting a profile
  applies its calibrated parameters automatically to every calculator.
- One-time migration from the old single spec (`@cbc:bender-spec-v1`) and custom
  spec list into a `source: 'custom'` "My Bender (migrated)" profile; old keys are
  kept for rollback.

### P0-3 Guided Calibration
- New field flow: pick conduit → mark 12 in from the end → bend a 90° stub →
  enter the measured stub height → reverse Actual Deduct (S − 12) and an
  estimated Actual Radius → [ Save Bender ].
- Users never touch deduct/radius/gain math. The previous 3-step parameter page
  is kept as "Advanced calibration". Pro feature.

### P0-4 Expected → Actual closed loop
- Result pages accept expected vs actual feedback and adjust the profile's
  calibration correction; the measured result then changes on later calculations.
  Undo and Reset Calibration supported.

### P0-5 Feasibility Engine
- Three-state check (✓ feasible / ⚠ tight / ✕ impossible) covering overlapping
  marks, tight straights, minimum stub, stock-length and remaining margin, plus
  suggestions (try a smaller angle / Minimum conduit required = developed
  length + 2 in). Pro sees the full panel; Free sees one risk hint and
  [ Check Bend Feasibility ].

### P0-6 Paywall rewrite + result hierarchy
- Paywall: "Bend It Right the First Time", calibration/accuracy/waste-reduction
  benefits, Pro Lifetime (`cbc_pro_lifetime`). "More calculators" messaging
  removed.
- Result pages show `Using My <name>` for a calibrated bender, or
  `Calculated using standard bender values.` + [ Calibrate My Bender ].
