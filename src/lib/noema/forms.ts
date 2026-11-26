// NOEMA Forms — the question model, validation and API DTOs.
//
// Single source of truth for the whole Forms module: the auth'd API routes
// persist questions as JSON in Form.questions, the public submit endpoint
// persists answers as JSON in FormResponse.answers, and the builder /
// responses / public submit views all speak these exact shapes. The module
// stays pure TypeScript (no React, no node-only imports) so it loads in the
// browser, in route handlers and in edge runtimes alike.

export type FormQuestionType =
  | 'short'
  | 'paragraph'
  | 'multiple'
  | 'checkbox'
  | 'dropdown'
  | 'rating'
  | 'scale'

export interface FormQuestion {
  id: string
  type: FormQuestionType
  title: string
  description?: string
  required: boolean
  /** multiple / checkbox / dropdown — the selectable choices. */
  options: string[]
  /** rating — maximum stars (default 5). */
  ratingMax?: number
  /** scale / linear — maximum value (default 5). */
  scaleMax?: number
}

export type FormAnswerValue = string | string[] | number

export interface FormAnswer {
  questionId: string
  value: FormAnswerValue
}

export type FormStatus = 'draft' | 'open' | 'closed'

// API DTOs — wire shapes returned by the forms endpoints ---------------------

export interface FormSummaryData {
  id: string
  slug: string
  title: string
  description: string
  status: FormStatus
  responseCount: number
  updatedAt: string
  createdAt: string
}

export interface FormDetailData {
  id: string
  slug: string
  title: string
  description: string
  status: FormStatus
  questions: FormQuestion[]
  responseCount: number
  updatedAt: string
}

/** What a public submitter needs — served without authentication. */
export interface PublicFormData {
  title: string
  description: string
  status: FormStatus
  questions: FormQuestion[]
}

export interface FormResponseData {
  id: string
  answers: FormAnswer[]
  submittedAt: string
}

// Limits ----------------------------------------------------------------------

export const FORM_QUESTION_TYPES: readonly FormQuestionType[] = [
  'short',
  'paragraph',
  'multiple',
  'checkbox',
  'dropdown',
  'rating',
  'scale',
]

export const FORM_STATUSES: readonly FormStatus[] = ['draft', 'open', 'closed']

export const MAX_FORM_TITLE = 120
export const MAX_FORM_DESCRIPTION = 2000
export const MAX_QUESTIONS = 100
export const MAX_OPTIONS = 25
export const MAX_QUESTION_TITLE = 500
export const MAX_OPTION_LABEL = 200
export const MAX_ANSWER_TEXT = 5000
export const DEFAULT_RATING_MAX = 5
export const DEFAULT_SCALE_MAX = 5
export const MAX_SCALE_POINTS = 10

// Guards ----------------------------------------------------------------------

export function isFormQuestionType(value: unknown): value is FormQuestionType {
  return (
    typeof value === 'string' &&
    (FORM_QUESTION_TYPES as readonly string[]).includes(value)
  )
}

export function isFormStatus(value: unknown): value is FormStatus {
  return (
    typeof value === 'string' &&
    (FORM_STATUSES as readonly string[]).includes(value)
  )
}

export function isChoiceType(type: FormQuestionType): boolean {
  return type === 'multiple' || type === 'checkbox' || type === 'dropdown'
}

export function isAnswerValue(value: unknown): value is FormAnswerValue {
  if (typeof value === 'string' || typeof value === 'number') return true
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

// Ids and factories -----------------------------------------------------------

/** Fresh question ids — browser and node safe. */
export function newQuestionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  }
  let out = ''
  for (let i = 0; i < 16; i++) out += Math.floor(Math.random() * 16).toString(16)
  return out
}

/** A new blank question of the given type, with sensible per-type defaults. */
export function makeQuestion(type: FormQuestionType, title = ''): FormQuestion {
  const question: FormQuestion = { id: newQuestionId(), type, title, required: false, options: [] }
  if (isChoiceType(type)) question.options = ['Option 1', 'Option 2']
  if (type === 'rating') question.ratingMax = DEFAULT_RATING_MAX
  if (type === 'scale') question.scaleMax = DEFAULT_SCALE_MAX
  return question
}

// Questions (de)serialization --------------------------------------------------

function validText(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.length > max) return null
  return value
}

function numericLimit(value: unknown, fallback: number): number | null {
  if (value === undefined || value === null) return fallback
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 2 ||
    value > MAX_SCALE_POINTS
  ) {
    return null
  }
  return value
}

/**
 * Validate + normalize a questions payload (PATCH bodies and parsed DB JSON).
 * Returns null when the payload is malformed; optional junk fields are
 * dropped rather than rejected so legacy rows keep loading.
 */
export function normalizeQuestions(raw: unknown): FormQuestion[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_QUESTIONS) return null

  const out: FormQuestion[] = []
  const seen = new Set<string>()

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null
    const q = item as Record<string, unknown>

    const id =
      typeof q.id === 'string' && q.id.length > 0 && q.id.length <= 64 ? q.id : null
    if (!id || seen.has(id)) return null
    seen.add(id)

    if (!isFormQuestionType(q.type)) return null

    const title = validText(q.title, MAX_QUESTION_TITLE)
    if (title === null) return null

    const description =
      q.description === undefined || q.description === null
        ? undefined
        : validText(q.description, MAX_QUESTION_TITLE)
    if (description === null) return null

    let required = false
    if (q.required !== undefined) {
      if (typeof q.required !== 'boolean') return null
      required = q.required
    }

    let options: string[] = []
    if (q.options !== undefined) {
      if (!Array.isArray(q.options) || q.options.length > MAX_OPTIONS) return null
      for (const option of q.options) {
        const label = validText(option, MAX_OPTION_LABEL)
        if (label === null) return null
        options.push(label)
      }
    } else if (isChoiceType(q.type)) {
      // Choice questions must always carry an options array.
      return null
    }

    const ratingMax = numericLimit(q.ratingMax, DEFAULT_RATING_MAX)
    if (ratingMax === null) return null
    const scaleMax = numericLimit(q.scaleMax, DEFAULT_SCALE_MAX)
    if (scaleMax === null) return null

    out.push({
      id,
      type: q.type,
      title,
      ...(description !== undefined ? { description } : {}),
      required,
      options,
      ...(q.type === 'rating' ? { ratingMax } : {}),
      ...(q.type === 'scale' ? { scaleMax } : {}),
    })
  }

  return out
}

/** Parse the Form.questions column; malformed rows degrade to an empty form. */
export function parseQuestions(json: string): FormQuestion[] {
  try {
    return normalizeQuestions(JSON.parse(json)) ?? []
  } catch {
    return []
  }
}

// Answers (de)serialization ----------------------------------------------------

/** Parse the FormResponse.answers column into the typed shape. */
export function parseAnswers(json: string): FormAnswer[] {
  try {
    const raw: unknown = JSON.parse(json)
    if (!Array.isArray(raw)) return []
    const out: FormAnswer[] = []
    for (const item of raw) {
      if (typeof item !== 'object' || item === null) continue
      const a = item as Record<string, unknown>
      if (typeof a.questionId !== 'string') continue
      if (!isAnswerValue(a.value)) continue
      out.push({ questionId: a.questionId, value: a.value })
    }
    return out
  } catch {
    return []
  }
}

// Public submission validation -------------------------------------------------

/**
 * Is this answer empty? Used by the public POST (required-question gate) and
 * by the submit view's inline validation.
 */
export function isAnswerEmpty(question: FormQuestion, value: unknown): boolean {
  if (value === undefined || value === null) return true
  switch (question.type) {
    case 'checkbox':
      return (
        !Array.isArray(value) ||
        value.length === 0 ||
        value.every((v) => typeof v === 'string' && v.trim() === '')
      )
    case 'rating':
    case 'scale': {
      if (typeof value === 'number') return false
      if (typeof value === 'string' && value.trim() !== '') {
        return !Number.isFinite(Number(value))
      }
      return true
    }
    default:
      return typeof value !== 'string' || value.trim() === ''
  }
}

/** Type-guard flavor of the above — an answer we would actually store. */
export function isAnswerFilled(
  question: FormQuestion,
  value: unknown
): value is FormAnswerValue {
  return !isAnswerEmpty(question, value)
}

function coerceAnswer(question: FormQuestion, value: unknown): FormAnswerValue | null {
  switch (question.type) {
    case 'short':
    case 'paragraph': {
      if (typeof value !== 'string' || value.length > MAX_ANSWER_TEXT) return null
      return value
    }
    case 'multiple':
    case 'dropdown': {
      if (typeof value !== 'string' || value.length > MAX_OPTION_LABEL) return null
      if (question.options.length > 0 && !question.options.includes(value)) return null
      return value
    }
    case 'checkbox': {
      if (!Array.isArray(value) || value.length > MAX_OPTIONS) return null
      const picks: string[] = []
      for (const v of value) {
        if (typeof v !== 'string' || v.length > MAX_OPTION_LABEL) return null
        if (question.options.length > 0 && !question.options.includes(v)) return null
        if (!picks.includes(v)) picks.push(v)
      }
      return picks
    }
    case 'rating':
    case 'scale': {
      const max =
        question.type === 'rating'
          ? question.ratingMax ?? DEFAULT_RATING_MAX
          : question.scaleMax ?? DEFAULT_SCALE_MAX
      const num = typeof value === 'number' ? value : Number(value)
      if (!Number.isInteger(num) || num < 1 || num > max) return null
      return num
    }
  }
}

export type SubmissionResult =
  | { valid: true; answers: FormAnswer[] }
  | { valid: false; message: string }

/**
 * Validate a public submission against the form's questions: required
 * questions must be answered, every stored value is coerced + checked
 * against its question type (options membership, numeric bounds).
 */
export function validateSubmission(
  questions: FormQuestion[],
  raw: unknown
): SubmissionResult {
  if (!Array.isArray(raw) || raw.length > MAX_QUESTIONS * 2) {
    return { valid: false, message: 'Invalid submission payload.' }
  }

  // Index the incoming answers by question id (last write wins).
  const submitted = new Map<string, unknown>()
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const entry = item as Record<string, unknown>
    if (typeof entry.questionId === 'string') submitted.set(entry.questionId, entry.value)
  }

  const answers: FormAnswer[] = []
  for (const question of questions) {
    const value = submitted.get(question.id)
    if (isAnswerEmpty(question, value)) {
      if (question.required) {
        return { valid: false, message: 'Please answer all required questions.' }
      }
      continue // optional and blank — don't store
    }
    const coerced = coerceAnswer(question, value)
    if (coerced === null) {
      return { valid: false, message: 'One of the submitted answers is invalid.' }
    }
    answers.push({ questionId: question.id, value: coerced })
  }

  return { valid: true, answers }
}
