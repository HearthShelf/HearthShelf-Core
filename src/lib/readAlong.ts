// Read+Listen timings: which sentence of the ebook is spoken when.
//
// A sentence is addressed by its document in the EPUB plus a character range,
// so the book file itself is never changed. Characters are counted WITHOUT
// whitespace: parsers and serializers disagree about line breaks and
// indentation, but never about the letters, so an offset means the same thing in
// the server's parser and in every browser.

/** One EPUB document's sentences. */
export interface ReadAlongDoc {
  /** Manifest href, relative to the package document and percent-decoded. */
  href: string
  /** Non-whitespace characters in the document's body. A reader that counts a
   *  different number has a different edition and must not highlight it. */
  chars: number
  /** Flat groups of four, in reading order:
   *  first character, character count, start in ms, duration in ms. */
  s: number[]
}

export interface ReadAlongTimings {
  version: 1
  durationSec: number
  docs: ReadAlongDoc[]
}

/** GET /hs/readalong/:itemId */
export type HSReadAlongResponse =
  | { available: true; timings: ReadAlongTimings }
  | { available: false; reason?: 'none' | 'book_changed' }

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0

/** The timings when they are well formed, else null. Both ends use this: the
 *  server before storing, a client before trusting an answer. */
export function parseReadAlongTimings(raw: unknown): ReadAlongTimings | null {
  const t = raw as Partial<ReadAlongTimings> | null
  if (!t || t.version !== 1 || !Array.isArray(t.docs)) return null
  if (typeof t.durationSec !== 'number' || !(t.durationSec > 0)) return null
  for (const d of t.docs) {
    if (!d || typeof d.href !== 'string' || !isCount(d.chars) || !Array.isArray(d.s)) return null
    if (d.s.length % 4 !== 0 || !d.s.every(isCount)) return null
    for (let i = 0; i < d.s.length; i += 4) if (d.s[i] + d.s[i + 1] > d.chars) return null
  }
  return t as ReadAlongTimings
}

/** Highlight behind the spoken sentence, per reader theme. */
export const READ_ALONG_COLORS = {
  dark: 'rgba(240,150,70,0.34)',
  sepia: 'rgba(214,120,40,0.30)',
  light: 'rgba(240,150,60,0.32)',
  paper: 'rgba(206,112,40,0.28)',
} as const

/** The books that can follow their audio (GET /hs/readalong). */
export interface HSReadAlongBooks {
  items: string[]
}

/** Marks a book that can follow its audio, in every app and on every theme. */
export const READ_ALONG_GOLD = '#e9b949'
