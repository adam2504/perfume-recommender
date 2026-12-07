# data/

**Which file is used where**
- **The engine and the live app** read `processed/perfumes.csv` (255 perfumes, 97 columns, 11 families), built by `01_raw_data_processing.ipynb`. Described at the bottom of this page.
- **The offline demo** (`web/src/api/mock.ts`) reads a JSON copy of `perfumes.csv` (Valentine's first table, 9 families), plus the bottle pictures from the processed table, built by `scripts/build_catalogue.py`.

Reference perfume dataset. **Built by Valentine Mellone** (team repo `nlp-parfums`, imported
on 17/11/2026), from the Hugging Face dataset
[MrBob23/perfume-description](https://huggingface.co/datasets/MrBob23/perfume-description)
(scraped from Fragrantica, licence **CC-BY-4.0**). Language of the project: **English**.

How it was built (cleaning, families, seasons, prices) is in
`notebooks/01_dataset_valentine.ipynb` (comments in French). The notebook reads the raw file
`data/raw/perfume_metadata.csv`. Since 27/11/2026 that raw file is in this repo too (unchanged copy of the
Hugging Face file, same CC-BY-4.0 licence and credit), for the new processing in `data/01_raw_data_processing.ipynb`.

## `perfumes.csv`: 255 perfumes (the first table, used by the offline demo)

| Column | Content |
|---|---|
| `perfume_id`, `name`, `brand`, `gender` | Identity. gender: `for women` / `for men` / `unisex` |
| `family`, `family_2` | Main and second olfactive family (9 families, below) |
| `accords_list` | Fragrantica accords, `; `-separated (64 different accords) |
| `top_notes`, `middle_notes`, `base_notes` | Notes, `; `-separated (415 different notes) |
| `description_clean` | Description without non-smell sentences (launch date, bottle, perfumer) |
| `profile_text` | Text given to SBERT: description + family + accords + notes (~143 words) |
| `seasons` | `spring` / `summer` / `fall` / `winter` (several possible) |
| `time_of_day` | `day` / `night` |
| `occasion` | `office` / `evening` / `casual` / `summer` / `cozy winter` |
| `intensity` | `light` / `moderate` / `strong` |
| `price_per_100ml_usd` | Real US retail price for 100 ml. **182 perfumes**, empty for the other 73 |
| `price_tier` | `budget` (< $80) / `mid-range` ($80–200) / `luxury` (> $200). All 255 (estimated from the brand when no price) |
| `price_source`, `source_url` | Where the price comes from (`retail sure`, `check`, …) |
| `keywords`, `url` | Accords + notes, Fragrantica page |

**The 9 families** (count): Gourmand 70, Citrus & Fresh 56, Amber & Spicy 40, Floral 38,
Woody 18, Aquatic 11, Fruity 11, Aromatic 6, Leather & Smoky 5.

## `prices/prix_us.csv`

Detail of each price with its source. Prices marked `check` still need a human check.

## Vocabulary contract

The UI options (`web/src/questionnaire/questions.ts`) and the engine use **exactly these values**
(families: the 11 of the processed table since 6 Dec 2026, contract v4.7).
The offline demo reads a JSON copy built by `scripts/build_catalogue.py`:

```bash
python3 scripts/build_catalogue.py   # data/perfumes.csv -> web/src/data/catalogue.json
```

## Longevity: an ESTIMATE (no column in the dataset)

**6 Dec 2026: the longevity question was removed from the app.** The real engine never used it, only the offline demo did. The estimate below stays in the catalogue for a possible later version with real data.

`scripts/build_catalogue.py` adds `longevity` (short / moderate / long) to the web catalogue only.
It is estimated, not measured: concentration read in the name (extrait, parfum, intense = longer,
eau de toilette, cologne = shorter) plus the main accords (woods, ambers, gourmands, leather =
longer, citrus and aquatic = shorter), then split in thirds. Replace it with real Fragrantica
longevity votes if the dataset teammate can add them.

## `processed/perfumes.csv`: the new table (255 perfumes, 97 columns)

Built from the raw file by `data/01_raw_data_processing.ipynb`, with the reasons for each choice.
Same source and licence (CC-BY-4.0). **This is the table the engine uses** (since 2 Dec 2026).

| Columns | Content |
|---|---|
| `url` | identifies a perfume (255 different) |
| `name`, `brand`, `gender`, `image_url` | display and filter. `image_url` is the bottle picture on Fragrantica's image server, shown on the cards, not stored here |
| `description`, `description_words` | raw description with tidy spaces, and its number of words |
| `votes_*` (6) | seasons, day and night, 0 to 1, relative to the perfume's most voted option |
| `accord_*` (64) | strength of each accord, 0 to 1, 0 when not listed |
| `family_*` (11), `main_family` | strongest accord of each family, and the family name for display. Our own grouping |
| `top_list`, `middle_list`, `base_list` | clean notes (412 different), `; `-separated |
| `price_per_100ml_usd`, `price_tier`, `price_source`, `source_url`, `intensity` | reused from Valentine's dataset. Intensity is an estimate. 73 perfumes have no price |
