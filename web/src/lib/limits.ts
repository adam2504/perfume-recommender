// Same limits as the API (api/main.py), so the app never sends a text the API would refuse.
// The model reads about 256 tokens (roughly 1,000 characters): a longer sentence would be cut anyway.
export const MAX_TEXT = 1000 // the description sentence
export const MAX_ANSWER = 300 // each free-text answer of the questionnaire
