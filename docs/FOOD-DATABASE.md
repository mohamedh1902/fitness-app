# Food database

The app searches about **159,000 foods on the device**: no network per keystroke, offline after the first
load, and barcodes of the bundled UK products work without internet.

| Kind | Source | Foods | Licence |
|---|---|---:|---|
| Generic (UK) | UK CoFID 2021 (McCance and Widdowson's, Public Health England) | 1,359 | Open Government Licence v3.0 |
| Generic (US) | USDA FoodData Central SR Legacy | 5,311 + 2,716 | Public domain (CC0) |
| Generic (US) | USDA FoodData Central Foundation Foods (Oct 2026 release) | 267 | Public domain (CC0) |
| Generic (US) | USDA FoodData Central FNDDS 2021-2023 survey foods (cooked and prepared forms) | 5,284 | Public domain (CC0) |
| Branded (UK) | Open Food Facts, products sold in the UK (export of 16 Dec 2026) | 144,162 | ODbL v1.0 (contents DbCL v1.0) |
| **Total** | | **159,099** | |

Generic: 14,937. Branded: 144,162. Exact figures for each build are in `docs/fooddb-build-report.json`.

The first 6,670 generic foods (CoFID + SR Legacy) live in `src/data/generic-foods.json` (from
`scripts/build-generic-foods.mjs`, Phase 5) and keep their ids. Everything else is in `public/fooddb/`.

## Quality rules (no invented values)

- Values are copied per 100 g (or 100 ml for drinks) exactly as the source publishes them, rounded to 0.1 g.
- A food is **left out**, never patched, when its source lacks energy, protein, carbohydrate or fat, when a macro is
  negative or over 100 g, when the macros add up to more than 100 g, when energy is over 900 kcal/100 g, or when the
  energy disagrees with the macros (4/4/9 kcal per gram, allowing for fibre, alcohol, polyols and label rounding).
  Fibre, sugar, saturated fat and salt are optional and shown as missing when the source has none.
- Two conversions are made, both standard: kJ to kcal (÷ 4.184) for labels that only give kJ, and sodium to salt
  (× 2.5) for USDA foods. USDA "carbohydrate by difference" slightly below zero (down to -1 g, measurement error in
  meat and fish) is shown as 0, as USDA does.
- Every food records its source and source id: `cofid-*`, `usda-*` (SR Legacy, Phase 5 ids), `sr-<fdc id>`,
  `fdn-<fdc id>`, `fndds-<fdc id>`, `off-<barcode>`. Search rows show the source; USDA foods are labelled "(US)".
- Raw and cooked forms stay separate foods with their own names ("..., raw", "..., roasted", "grilled ...").
- Duplicates: generic foods are de-duplicated by name across datasets (the first, most UK-relevant, wins; SR Legacy
  household portions are attached to the identical foods already bundled); Open Food Facts products by barcode, then
  by brand + name + energy (the most scanned copy is kept). Search also hides any row identical to one above it.
- Left out on purpose: USDA infant foods, the regional "American Indian/Alaska Native" set and lab quality-control
  samples; Open Food Facts products without a name, without a complete label, or whose name is in another language
  (they remain reachable through the live online search).

## Ranking

`src/core/foodSearch.ts` scores names (all query words must match; preparation, brand, dishes, offcuts and meat-free
copies adjust the order). `src/data/foodDb.ts` adds a small lead for generic foods and for products commonly scanned
in the UK (from Open Food Facts popularity tags), corrects a rare misspelling to the common word ("brocoli"), and only
fully scores the likeliest 1,500 candidates of a very broad half-typed word, which keeps each keystroke at about
20 ms on a desktop CPU with all 159,000 foods loaded.

## Loading on the phone

- `public/fooddb/manifest.json` lists the shards. Shards are tab-separated text, one food per line, with a content
  hash in the file name. About 17 MB uncompressed, about 5.9 MB as sent (GitHub Pages compresses them).
- Generic foods load first (search works at once); the 4 branded shards download together and are indexed in
  batches of 3,000 in the background ("Adding UK branded products…"). Measured in headless Chrome: first results
  about 0.35 s after typing, branded products ready about 2 s later.
- The service worker keeps shards after the first download (cache-first, by hash) and checks the manifest
  network-first, so a new build replaces the data and an old phone keeps working offline.
- Foods are kept as their text line and turned into objects only when matched or shown.

## Updating

```bash
bash scripts/fooddb/fetch.sh      # downloads ~1.6 GB into data-sources/raw/ (not committed)
node scripts/fooddb/build.mjs     # ~3 minutes; rewrites public/fooddb/ and docs/fooddb-build-report.json
npx vitest run tests/unit/fooddb.test.ts
```

Update the USDA release names in `fetch.sh` when FoodData Central publishes new ones. Ids are stable, and foods
people already logged keep their own saved copy, so a rebuild never changes diary history.

## Not included, and why

- **Canadian Nutrient File**: its download host (health-infobase.canada.ca) is blocked from the build environment,
  and its generic foods overlap heavily with USDA. Can be added to `build.mjs` the same way if that host is allowed.
- **USDA Branded Foods**: US products and labels, not UK.
- **UK restaurant chains**: no openly licensed dataset of UK restaurant menus exists; chains publish nutrition under
  copyright. Packaged products from chains (Greggs, Pret, Nando's sauces, etc.) are included where Open Food Facts has
  them, and USDA's "Restaurant Foods" and "Fast Foods" categories (US chains) are included, labelled (US).
