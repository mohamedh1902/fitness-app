#!/usr/bin/env bash
# Download the food database sources into data-sources/raw/ (ignored by git). About 1.6 GB, mostly the
# Open Food Facts export. Update the USDA release names below when FoodData Central publishes new ones
# (https://fdc.nal.usda.gov/download-datasets).
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p data-sources/raw && cd data-sources/raw
FDC=https://fdc.nal.usda.gov/fdc-datasets
for f in FoodData_Central_foundation_food_json_2026-10-29 FoodData_Central_sr_legacy_food_csv_2018-04 FoodData_Central_survey_food_csv_2024-10-31; do
  [ -f "$f.zip" ] || curl -fsSL -o "$f.zip" "$FDC/$f.zip"
  [ -d "$f" ] || { mkdir -p "$f" && unzip -oq "$f.zip" -d "$f"; }
done
# Open Food Facts full export (tab-separated, refreshed daily)
curl -fsSL -z en.openfoodfacts.org.products.csv.gz -o en.openfoodfacts.org.products.csv.gz https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz
echo "sources ready in $(pwd)"
