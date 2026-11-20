// Questionnaire definition, as data.
// The UI renders whatever is in QUESTIONS, so adding a question = adding one object here.
// The brief asks for several question types: open text, Likert, single choice,
// multiple choice, checkboxes and guided (yes/no then follow-up). All are covered below.
//
// Option values (families, notes, occasions, seasons, gender) are the dataset's values
// (lib/vocab.ts), so the engine can compare them directly.

import { DISLIKE_CANDIDATES, GENDERS, OCCASIONS, POPULAR_NOTES, SEASONS } from '@/lib/vocab'
import type { Answers } from '../types'

export type QuestionKind = 'text' | 'likert' | 'single' | 'multi' | 'yesno' | 'budget' | 'prefs'

export interface Question {
  key: keyof Answers
  kind: QuestionKind
  title: string
  help?: string
  placeholder?: string
  options?: string[]
  /** Likert labels for 1 and 5. */
  scale?: [string, string]
  /** Guided question: only show this question when the condition is true. */
  showIf?: (a: Answers) => boolean
}

/** Steps group questions into screens so the user can move back and forth. */
export interface Step {
  id: string
  title: string
  questions: Question[]
}

// Option values = dataset values (see lib/vocab.ts and data/README.md).
export const EMOTIONS = [
  'confident', 'elegant', 'calm', 'joyful', 'seductive',
  'energetic', 'cozy', 'mysterious',
]

export const STEPS: Step[] = [
  {
    id: 'describe',
    title: 'Describe it',
    questions: [
      {
        key: 'description',
        kind: 'text',
        title: 'Describe the perfume you are looking for',
        help: 'Your own words. This is what the semantic engine reads first.',
        placeholder:
          'e.g. Something fresh and elegant for work, a bit woody, with a light touch of flowers.',
      },
      {
        key: 'avoid',
        kind: 'text',
        title: 'Anything you want to avoid?',
        placeholder: 'e.g. too sweet, vanilla, heavy oud',
      },
    ],
  },
  {
    id: 'taste',
    title: 'Taste',
    questions: [
      // 3-position toggles (fuzzy UI): must have / nice to have / not needed.
      { key: 'familyPrefs', kind: 'prefs', title: 'What should it smell like?' },
      { key: 'notesLiked', kind: 'multi', title: 'Notes you love', options: POPULAR_NOTES },
      { key: 'notesAvoided', kind: 'multi', title: 'Notes you cannot stand', options: DISLIKE_CANDIDATES },
      { key: 'emotions', kind: 'multi', title: 'How should it make you feel?', options: EMOTIONS },
      {
        key: 'emotionText',
        kind: 'text',
        title: 'A memory or mood it should remind you of (optional)',
        placeholder: 'e.g. a summer evening by the sea',
      },
      {
        key: 'hasReference',
        kind: 'yesno',
        title: 'Is there a perfume you already love?',
      },
      {
        key: 'referencePerfume',
        kind: 'text',
        title: 'Which one?',
        placeholder: 'Name and brand',
        // Guided question: only asked when the previous answer is "yes".
        showIf: (a) => a.hasReference === true,
      },
    ],
  },
  {
    id: 'context',
    title: 'Context',
    questions: [
      { key: 'occasion', kind: 'single', title: 'Main occasion', options: OCCASIONS },
      { key: 'seasons', kind: 'multi', title: 'Seasons', options: SEASONS },
      { key: 'gender', kind: 'single', title: 'For whom?', options: GENDERS },
      { key: 'intensity', kind: 'likert', title: 'Intensity', scale: ['Skin scent', 'Very strong'] },
      { key: 'longevity', kind: 'likert', title: 'Longevity (estimated)', scale: ['A few hours', 'All day'] },
      { key: 'budgetMax', kind: 'budget', title: 'Max budget ($ per 100 ml)' },
    ],
  },
]

export const EMPTY_ANSWERS: Answers = {
  description: '',
  familyPrefs: {},
  notesLiked: [],
  notesAvoided: [],
  gender: null,
  emotions: [],
  emotionText: '',
  occasion: null,
  seasons: [],
  intensity: null,
  longevity: null,
  budgetMax: null,
  hasReference: null,
  referencePerfume: '',
  avoid: '',
  clarifications: {},
}
