import { en, type Messages } from './en'
import { hi } from './hi'

/**
 * To add a language: create i18n/<code>.ts (copy hi.ts, translate the values), then add ONE line here.
 * `name` is written in that language itself, so people can find theirs in the menu.
 */
export const LANGUAGES = {
  en: { name: 'English', short: 'EN', messages: en as Messages, locale: 'en-IN' },
  hi: { name: 'हिन्दी', short: 'हि', messages: hi, locale: 'hi-IN' },
} as const

export type LanguageCode = keyof typeof LANGUAGES
export const LANGUAGE_KEY = 'civiceye-lang'
export const DEFAULT_LANGUAGE: LanguageCode = 'en'

export function isLanguage(value: unknown): value is LanguageCode {
  return typeof value === 'string' && value in LANGUAGES
}
