# free-exercise-db (data only)

Source: https://github.com/yuhonas/free-exercise-db, `dist/exercises.json`, fetched 2026-12-16.
Licence: The Unlicense (public domain), see LICENSE.

Only the text data is vendored. The `images` field was removed on purpose: the upstream README warns
that the images' licensing has not been confirmed, so this app does not use them.

`scripts/build-catalogue.mjs` maps this file to the app's exercise schema, removes duplicates of the
app's own library, and writes `src/data/catalogue.json`.
