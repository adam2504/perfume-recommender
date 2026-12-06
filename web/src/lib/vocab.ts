// Shared vocabulary = the values of the reference dataset (data/perfumes.csv, built by Valentine).
// The UI options, the mock engine and the real engine all use EXACTLY these values.
// Friendly labels, examples and note groups come from Valentine's questionnaire (app/questionnaire.py).

/** The 11 scent families of the processed dataset (data/processed/perfumes.csv, family_* columns),
 *  exactly as the engine names them, with a plain-language label and example smells. */
export const FAMILY_INFO: Record<string, { label: string; examples: string }> = {
  Citrus: { label: 'Citrusy', examples: 'lemon, orange, grapefruit, bergamot' },
  'Fresh & Aquatic': { label: 'Fresh & sea', examples: 'sea breeze, salty skin, ozonic, mineral' },
  'Aromatic & Green': { label: 'Herbs & green', examples: 'lavender, sage, freshly cut grass, classic barbershop' },
  Floral: { label: 'Flowers', examples: 'rose, jasmine, iris, a bouquet of white flowers' },
  Fruity: { label: 'Fruity', examples: 'peach, pear, cherry, tropical fruits' },
  'Sweet & Gourmand': { label: 'Sweet & edible', examples: 'vanilla, caramel, chocolate, coffee, honey' },
  Spicy: { label: 'Spicy', examples: 'cinnamon, cardamom, pepper, anise' },
  'Amber & Resins': { label: 'Warm & ambery', examples: 'amber, balsamic resins, beeswax' },
  'Woods & Mosses': { label: 'Woody', examples: 'cedar, sandalwood, oud, patchouli, moss' },
  'Musky & Powdery': { label: 'Musky & powdery', examples: 'clean musk, powder, soap, aldehydes' },
  'Leather & Smoky': { label: 'Leather & smoke', examples: 'leather jacket, tobacco, campfire, incense' },
}
export const FAMILIES = Object.keys(FAMILY_INFO)

export const SEASONS = ['spring', 'summer', 'fall', 'winter']

/** Dataset occasions (the dataset's "summer" occasion is covered by the season question). */
export const OCCASION_INFO: Record<string, string> = {
  office: 'At work or school',
  casual: 'Every day, weekends',
  evening: 'Going out at night, dates',
  'cozy winter': 'Cozy winter days',
}
export const OCCASIONS = Object.keys(OCCASION_INFO)

export const INTENSITIES = ['light', 'moderate', 'strong']
/** Likert 1..5 of the questionnaire -> dataset intensity. */
export const likertToIntensity = (n: number) => (n <= 2 ? 'light' : n === 3 ? 'moderate' : 'strong')

export const GENDERS = ['for women', 'for men', 'unisex']

/** Most common notes, grouped (Valentine's questionnaire): "Notes you love" pills. */
export const NOTE_GROUPS: Record<string, string[]> = {
  Citrus: ['bergamot', 'lemon', 'mandarin orange', 'grapefruit', 'orange', 'neroli'],
  Flowers: ['jasmine', 'rose', 'orange blossom', 'iris', 'violet', 'tuberose', 'lily-of-the-valley', 'ylang-ylang', 'peony'],
  Fruits: ['pear', 'raspberry', 'black currant', 'peach', 'apple', 'plum', 'pineapple', 'strawberry', 'coconut'],
  Spices: ['pink pepper', 'cinnamon', 'cardamom', 'ginger', 'saffron', 'nutmeg', 'black pepper'],
  Herbs: ['lavender', 'mint', 'sage', 'geranium'],
  Sweet: ['vanilla', 'tonka bean', 'caramel', 'coffee', 'rum', 'heliotrope'],
  Woods: ['sandalwood', 'cedar', 'vetiver', 'patchouli', 'oakmoss', 'oud'],
  Sea: ['sea water', 'salt', 'seaweed'],
  'Warm & musky': ['musk', 'amber', 'benzoin', 'ambergris', 'labdanum'],
  Smoky: ['incense', 'leather', 'tobacco'],
}
export const POPULAR_NOTES = Object.values(NOTE_GROUPS).flat()

/** Notes that often divide people: "Notes to avoid" pills (Valentine's list). */
export const DISLIKE_CANDIDATES = [
  'oud', 'patchouli', 'vanilla', 'musk', 'leather', 'tobacco', 'incense',
  'coconut', 'lavender', 'rose', 'cinnamon', 'caramel', 'tuberose', 'mint',
]

/** Budget options in US$ per 100 ml (dataset tiers: budget < $80, mid-range $80-200, luxury > $200). */
export const BUDGET_OPTIONS = [80, 150, 200, 300]
