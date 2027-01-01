/**
 * English text. This file is the source of truth for the keys: `MessageKey` is made from it, and every other language
 * file must provide every key (the compiler checks), so a language can never be half finished by accident.
 * Use {name} for values that are filled in, e.g. t('footer.copyright', { year: 2027 }).
 */
export const en = {
  'nav.main': 'Main',
  'nav.reports': 'Reports',
  'nav.map': 'Map',
  'nav.myReports': 'My reports',
  'nav.moderation': 'Moderation',
  'nav.admin': 'Admin',
  'nav.report': 'Report a problem',
  'nav.login': 'Log in',
  'nav.register': 'Register',
  'nav.logout': 'Log out',
  'nav.menuOpen': 'Open menu',
  'nav.menuClose': 'Close menu',
  'theme.toDark': 'Switch to dark theme',
  'theme.toLight': 'Switch to light theme',
  'lang.label': 'Language',
  'footer.tagline': 'Report problems. Track fixes. Together.',
  'footer.explore': 'Explore',
  'footer.copyright': '© {year} CivicEye',
} as const

export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
