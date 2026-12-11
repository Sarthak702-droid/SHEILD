# SHIELD design system and landing-page design record

Updated 9 December 2026. Companion to `02_SHIELD_Brand_and_UX.pdf`; where the two differ, this file records the change and the reason.

## 1. Identity

| Asset | Path | Use |
| :--- | :--- | :--- |
| Symbol (colour, mono, reverse) | `docs/brand/shield-mark*.svg` | App chrome, favicons, documentation |
| Horizontal lockup (colour, mono, reverse) | `docs/brand/shield-lockup-horizontal*.svg` | Headers, presentations |
| Primary lockup with descriptor | `docs/brand/shield-lockup-primary*.svg` | Title slides, document covers, Open Graph |
| Stacked lockup | `docs/brand/shield-lockup-stacked*.svg` | Square placements, README |
| App icon tile | `frontend/public/icon.svg`, `frontend/public/icons/*.png` | PWA manifest, Apple touch icon |
| Favicon (optical variant) | `frontend/public/favicon.svg` | 16–32 px; heavier plate, larger marker |
| Open Graph image | `frontend/public/og.png` | Link previews |

All SVG lockups are generated from one geometry definition by `scripts/build_brand.py`; the wordmark is converted to outlines from the bundled Archivo font, so the assets do not depend on installed fonts. PNG icons and the OG image come from `frontend/scripts/rasterize-brand.mjs`. Public copies live in `frontend/public/brand/` and the React component is `frontend/src/brand.tsx`.

**Concept.** A squared survey plate (the shield), an open-pit bench profile descending left to right, and a teal observation point. The benches are the one mining-specific form the Joda–Barbil terrain actually has; the point is the recorded report. The brand document ruled out hard hats, pickaxes, medical crosses and official seals, and that rule is kept.

**Previous problem.** The in-app logo was a generic Lucide shield icon and the README art used gradients, glows and orbit animations that looked machine-generated and contradicted the brand document's "matte surfaces, no glow" rule.

**Rules.** Clear space of one marker diameter around the symbol. Minimum symbol size 24 px; use `favicon.svg` at 16 px. One-colour version is mandatory for print. Reverse version only on Ink. Do not rotate, add gradients or outline the wordmark.

## 2. Tokens

Source of truth: the `:root` block in `frontend/src/style.css`.

### Colour

| Token | Value | Role |
| :--- | :--- | :--- |
| `--ink` | `#142B3B` | Headings, body on paper, logo, navigation |
| `--ink-soft` | `#1F3A4D` | Illustration fills |
| `--teal` / `--teal-dark` | `#006B64` / `#00554F` | Primary action, focus ring, links, hover |
| `--teal-soft` / `--teal-light` | `#E8F3EF` / `#6BC4B5` | Selected surfaces, reverse-logo accent |
| `--muted` | `#52616B` | Secondary text (6.4:1 on white) |
| `--line` / `--line-strong` | `#C6D0D5` / `#6C8590` | Dividers / interactive outlines |
| `--paper` / `--paper-deep` / `--surface` | `#F4F7F8` / `#E9EEF0` / `#FFFFFF` | Page, inset, cards |
| `--ore` / `--ore-soft` / `--dust` | `#8C3F22` / `#F6EBE4` / `#D9CBB8` | Problem context only. Laterite earth of the ore belt. Never for actions or status. |
| `--info`, `--attention`, `--urgent`, `--complete` (+ `-bg`) | per brand doc | Status, always with a text label |

Contrast: `--ore` on `--paper` is 6.6:1; all text pairs used on the landing page meet 4.5:1 and were checked by axe in `frontend/tests/landing.spec.ts`.

### Type

| Token | Face | Role |
| :--- | :--- | :--- |
| `--font-display` | Archivo (variable weight, latin subset, self-hosted) | Headlines, buttons, numerals |
| `--font-body` | Noto Sans (variable weight, latin subset, self-hosted), then Noto Sans Oriya (Odia subset, 400/700, self-hosted) | Body text in the app and landing page; brand doc choice, now bundled instead of relying on the OS. The Odia face only loads for Odia glyphs (draft Odia, FEAT-19) |
| `--font-mono` | IBM Plex Mono 500 | Timestamps, routes, section numbers, ledger rows |

Fonts live in `frontend/public/fonts/` with their OFL licences, are preloaded from `index.html`, and are precached by the service worker. The CSP forbids remote fonts, so nothing is fetched from Google Fonts.

Scale on the landing page: display `clamp(36px, 4.8vw, 62px)`; section `clamp(28px, 3.6vw, 46px)`; feature `clamp(22px, 2.4vw, 30px)`; body 15–17 px at 1.55–1.65 line height; mono 12.5 px uppercase with 0.06em tracking. App screens keep the brand document's 16–18 px body and 48 px touch rows.

### Space, shape, elevation, motion

* Spacing: `--space-1` 4 px to `--space-9` 96 px on an 8 px rhythm. Landing section padding `clamp(64px, 9vw, 120px)`.
* Radius: 4 / 8 / 12 px. Phone frames use 24 px only to depict a device.
* Shadows: `--shadow-1` for hover lift, `--shadow-2` for device frames. Nothing else is elevated.
* Motion: `--duration-fast` 140 ms for local feedback (brand doc 120–180 ms), `--duration-base` 220 ms for chrome, 480–900 ms for entrance only. Eases are `power3.out`/`cubic-bezier(0.22,1,0.36,1)`.
* Breakpoints: 480, 600/640, 768, 1024, 1280.

## 3. Landing-page information architecture

Route `/` (alias `/about`) for signed-out visitors. Signed-in users are redirected to their workspace as before. The `GET /api/v1/public/config` flag `public_landing` now defaults to on; set `SHIELD_PUBLIC_LANDING=0` to send `/` to sign-in instead.

| # | Section | Purpose | Source of claims |
| :-- | :--- | :--- | :--- |
| – | Hero | Dark ink stage on the shared container rail; faint elevation contours as backdrop; two-line headline (statement in white, payoff in teal, never split mid-line); three-point proof strip; interactive four-step case dossier (sample record, keyboard-operable tab list) beside the copy; routes invited users to sign-in | PRD §2, §6 |
| – | Facts | Four recorded verification numbers that count up once in view | README verification table |
| 01 | The problem | Three failure modes with sketched icons; cited regional context | PRD §1, §4, references S1–S4 |
| 02 | How it works | Five handoffs as an auto-advancing, keyboard-operable tab list with the real screen for each step | README loop |
| 03 | Walk one case through | Interactive ledger: every button is a real transition in the state model; the contractor self-closure attempt shows the server's 403 | `main.tsx` labels, `docs/ROLE_ACCESS.md` |
| 04 | Capabilities | Six capabilities in a bento grid, each with who / how / outcome | PRD FR01–FR14; geofencing migration |
| 05 | Roles | Role switcher: can / cannot per role with its default route and screen | README role table, `docs/ROLE_ACCESS.md` |
| 06 | Evidence & security | Controls and rendered screens on an ink stage | README verification table |
| 07 | Boundaries | What the product does not do | PRD boundary, FEAT-22 |
| – | Access | Sign in / repository / help. No pricing, waitlist or contact form the team does not operate | FEAT-22 |

Removed: the previous `/about` text page (`PublicExplanation`), which duplicated the help page and offered no product explanation.

## 4. Motion

Implemented in `frontend/src/landing/motion.ts` with GSAP 3.15, ScrollTrigger and Lenis inside `gsap.context` and `gsap.matchMedia`:

* Hero entrance: eyebrow, headline words, lede, actions, proof strip, dossier (staggered, 0.5–1.2 s). The dossier then steps once through its four stages and stops on the closed state; any click or arrow key stops the auto-advance.
* Spot icons: `frontend/src/landing/sketch.tsx` converts polylines into jittered Catmull-Rom curves (deterministic seed, no SVG filters). Each icon group is primed with `stroke-dasharray` and drawn to zero when it enters the viewport.
* Sketched section icons draw themselves when they enter the viewport.
* Section reveals: `ScrollTrigger.batch` on `[data-reveal]`, once, 24 px rise.
* Facts: `[data-count]` counters tween to their recorded values once.
* Case journey: the vertical connector draws with scroll scrub; the step list auto-advances every 5.2 s and pauses on hover, focus, the pause button, or reduced motion.
* Screen frames: pointer-driven perspective tilt on fine pointers only; `[data-parallax]` offsets of up to 18 px.
* Lenis provides inertia scrolling and drives `ScrollTrigger.update`; anchor links scroll through it with a 72 px header offset. It is created only in the no-preference branch and destroyed on unmount.

Under `prefers-reduced-motion: reduce` no tweens are created, no Lenis instance exists, counters show final values and all content is visible; the test `L05` asserts this. Everything reverts on unmount. There are no carousels and no shimmering numbers.

## 5. Decisions

| Previous problem | Change | Why |
| :--- | :--- | :--- |
| `/` sent visitors straight to a sign-in form | Public landing at `/`, default on | FEAT-22 asks for a public explanation once M0 is complete; M0 is recorded complete |
| Generic shield icon and gradient README art | Bench-profile mark, generated identity system | Product-specific, works at 16 px, honours "no glow, no clipart" rule |
| Body font depended on the OS having Noto Sans | Self-hosted latin subsets, preloaded | Consistent rendering; CSP already forbids remote fonts |
| Marketing could drift into unverifiable claims | All copy in `content.ts`, sourced per section; no testimonials, partners, percentages | PRD evidence labels; FEAT-22 prohibitions |
| Screenshots could be mistaken for live deployments | Captions state "rendered from the current build, synthetic data" | Honesty rule in the brand document |
| Heavy app bundle served to landing visitors | Landing code-split into its own chunk; GSAP only loads with it | Keep the field PWA shell unchanged |

## 6. Measured results (9 December 2026, redesign)

Lighthouse 12 against the production build served by `vite preview` on a local machine, no backend attached (the two console 502s are the absent API, not page errors). Mobile preset simulates slow 4G and a 4x CPU slowdown; two runs shown.

| Preset | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
| :--- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| Mobile, run 1 | 77 | 100 | 96 | 100 | 3.3 s | 0 | 470 ms |
| Mobile, run 2 | 78 | 100 | 96 | 100 | 3.5 s | 0 | 410 ms |
| Desktop | 99 | 100 | 96 | 100 | 0.7 s | 0 | 60 ms |

Mobile total blocking time rose from about 150 ms in the first design because the redesign adds Lenis and more ScrollTrigger instances; icon sketch paths use `pathLength="1"` so priming them needs no layout measurement. The remaining cost is dominated by the application entry bundle, which is unchanged.

Best-practices loses points only for the console 502s and missing source maps. The mobile LCP element is the hero lede, which paints after the application entry bundle (React, Dexie, workspace code, ~193 KB gzip) has executed; the landing chunk itself is 57 KB gzip including GSAP and is preloaded from `index.html`. Reaching the 2.5 s mobile LCP target needs the workspace code split out of the entry, which is the next step and outside this change.

Browser suite (`scripts/check_access.py --suite browser`, isolated database): 61 scenarios including the six new landing tests and an axe WCAG 2.2 AA pass. Backend suite: 99 passed.

Re-run:

```bash
# From the repository root. Port 4300: Firefox-based browsers refuse 4190.
(cd frontend && npm run build) && python3 scripts/build_sw.py
(cd frontend && npx vite preview --port 4300 --strictPort) & PREVIEW=$!
until curl -fs http://127.0.0.1:4300/ >/dev/null; do sleep 1; done
export CHROME_PATH=$(ls -d ~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome | tail -1)
npx -y lighthouse@12 http://127.0.0.1:4300/ --chrome-flags="--headless=new"                   # mobile (default preset)
npx -y lighthouse@12 http://127.0.0.1:4300/ --preset=desktop --chrome-flags="--headless=new"  # desktop
kill $PREVIEW
```
