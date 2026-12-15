# Fitness & Wellness (working name)

An all-in-one nutrition, adaptive calorie coaching, strength training, activity and wellness app.
It is UK-first: kg, st & lb, kcal, and UK products from Open Food Facts. It is built as an installable
web app (PWA) that runs fully on the device and works offline. It is structured so it can be wrapped as
a native iOS/Android app with Capacitor later.

## Run it

```bash
npm install
npm run dev        # local dev server
npm run build      # type-check + production build into dist/
npm test           # 62 unit tests (maths, coaching, workouts, food data, storage)
npm run e2e        # browser journeys against the production build (needs Chrome)
```

`dist/` is a static site. Host it on any HTTPS static host and open it on a phone, then use
"Add to Home Screen" to install it.

## What's in it

| Area | Status |
|---|---|
| Onboarding (units, body stats, activity, goal and rate, diet, starting plan) | Done |
| Food diary: meals, search, recent, favourites, custom foods, corrections, quick add, copy/move, undo | Done |
| UK food search and barcode lookup (Open Food Facts, live from the device) | Done; needs internet |
| Barcode scanner (camera, photo fallback, manual entry) | Done; camera needs HTTPS |
| Recipes (raw vs cooked weight), saved meals, meal planner, shopping list | Done |
| AI meal logging from text or photo, always labelled as an estimate and editable | Done; needs your Anthropic API key |
| Trend weight, adaptive expenditure, weekly check-in (you accept or decline) | Done |
| Body measurements and progress photos with side-by-side compare | Done |
| Workouts: about 90 exercises, routines, programmes, starter templates, live logging, supersets, warm-up/drop/failure sets, RIR, rest timer, progression suggestions, PRs, history, editing | Done |
| Steps, cardio, water, wellness check-in, readiness | Done (manual entry on web) |
| Progress analytics with ranges and period comparison | Done |
| Coach chat: quick answers offline from your own data; full coaching with an API key | Done |
| Goals, habits, streaks, supplements, notifications | Done (web notification limits apply) |
| Export (JSON and CSV), import, delete everything | Done |

## The maths (all on-device, see `src/core/`)

- **BMR:** Mifflin–St Jeor, or Katch–McArdle only when a measured body-fat % is entered.
- **Starting maintenance:** BMR × activity factor from steps and training days. It is labelled an estimate.
- **Trend weight:** a time-aware exponential moving average (alpha 0.1, gaps handled).
- **Adaptive expenditure:** average logged intake minus the weight-trend slope × 7,700 kcal/kg, over 28 days.
  It needs at least 10 logged days, 5 weigh-ins and a 10-day span. It moves slowly: each step is capped at
  50 kcal/day. Confidence levels are insufficient, low, moderate or high. Days under 800 kcal, and days you
  mark as incomplete, are left out.
- **Weekly check-in:** suggests a change only with moderate or high confidence and at least 80% of days logged.
  It is capped at ±200 kcal a week and never applied without your tap.
- **Safety limits:** loss up to 1% of body weight a week, gain up to 0.5%, and calorie floors of 1,200 (female)
  and 1,500 (male).
- **Strength:** e1RM uses Epley for 12 reps or fewer. Double progression with a deload after stalls; low
  readiness holds the weight.

Checked in the browser tests: 35 days of 2,200 kcal intake with weight falling about 0.35 kg a week gives an
expenditure estimate of 2,589 kcal. The true value is about 2,585. The check-in then suggests +200 kcal (capped),
not the full jump.

## Integrations: what's real and what each needs

Nothing here pretends to be connected. The app's Integrations screen shows the same status.

| Integration | State | What's needed |
|---|---|---|
| Open Food Facts (UK search, barcodes) | Working, called from the device | Nothing. Public API, no key. Coverage of UK products is good but not complete; unknown barcodes go to "create food" with a link to contribute. |
| Anthropic (AI meal estimates, coach chat) | Working with a key | You paste your own API key in You → AI coach. It is stored only on the device. For a public release, move calls behind a small server proxy so keys aren't in the browser. |
| UK CoFID (McCance & Widdowson) generic foods | Not imported | Download the CoFID spreadsheet from gov.uk and run an import script (planned). It couldn't be downloaded from the build environment. |
| Apple Health (steps, workouts, weight, sleep, HRV) | Not available on web | Needs the Capacitor iOS build with a HealthKit plugin and an Apple Developer account. Cardio records already carry an `externalId` so imports won't double count. |
| Google Health Connect | Not available on web | Needs the Capacitor Android build with a Health Connect plugin. |
| Cloud sync and accounts | Not set up | Planned on Supabase (London/EU region, row-level security). Needs an account to be created, which needs Jose's go-ahead. |
| Push notifications | Web only, while the app is open | Reliable reminders need the native build (local notifications). |

## Privacy (UK GDPR)

All data stays in the browser's IndexedDB on the device. Only two things go out: food searches to Open Food
Facts, and AI requests to Anthropic (only if a key is added and the user allows data access). Users can export,
import and permanently delete everything from You → Your data. Progress photos never leave the device and aren't
included in exports.

## Code map

```
src/core/       pure logic: units, dates, nutrition, energy, trend, expenditure, coaching, workout, wellness
src/data/       built-in exercise library
src/db/         Dexie (IndexedDB) schema and repository functions (undo stack, export, delete)
src/services/   Open Food Facts client, Anthropic client, read-only data tools for the coach
src/features/   screens: onboarding, home, food, workout, progress, profile, assistant
src/ui/         design system pieces (sheets, inputs, charts)
tests/unit/     vitest
tests/e2e/      browser journeys (Playwright driving Chrome)
```

## Next steps

1. Wrap with Capacitor and add HealthKit and Health Connect.
2. Supabase sync with an account (needs approval to create it).
3. CoFID import for generic UK foods.
4. A server proxy for AI so users don't need their own key.
