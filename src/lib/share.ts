// Share links: the grammar of `/share/<id>?t=<seconds>` and the rules for
// landing a shared book in the recipient's own library.
//
// Shared because four surfaces have to agree on it - the control plane mints the
// id, the web app resolves it, mobile builds and consumes it, and the self-hosted
// app does both - and a link is a durable artifact. Someone's text message from
// last year has to keep opening the right book, so the parsing rules can only
// ever get MORE permissive, never less.
//
// WHY A SHARE LINK CARRIES NO ITEM ID
//
// An ABS library item id is a UUID minted by one self-hosted server. It is
// meaningless on any other box, and most recipients have no box at all. So a
// share link identifies the BOOK (title/author/narrator/ASIN) and the recipient's
// client decides whether it holds a copy, using the same matcher the Request
// button uses (ownedMatch.ts). See `matchSharedBook` at the bottom.
import { formatTimestamp } from './format.ts'
import { buildOwnedIndex, ownedMatchKey, type OwnedBookLike } from './ownedMatch.ts'

/** Public ids are 8 chars. ~40 bits over the 31-char alphabet below. */
export const SHARE_ID_LENGTH = 8

/**
 * The id alphabet: upper-case, minus the four characters people mis-copy
 * (`0/O`, `1/I/L`). Same set the control plane already uses for pairing and
 * invite codes, for the same reason - these ids get read aloud and retyped.
 *
 * Ids are OPAQUE. Nothing about the book is encoded in them, so two people
 * sharing the same book produce different links and a link reveals nothing
 * before it is resolved.
 */
export const SHARE_ID_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Canonical path for a share id, no origin. */
export function shareLinkPath(id: string): string {
  return `/share/${id}`
}

/**
 * Normalize a typed or pasted id for lookup: upper-case and drop anything
 * outside the alphabet. Lets `7bqk2m`, `7BQK2M` and a trailing-punctuation
 * paste from a chat app all resolve. Returns '' when nothing usable is left.
 */
export function normalizeShareId(raw: string | null | undefined): string {
  if (!raw) return ''
  const bare = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  // The alphabet excludes O/I/L and 0/1 precisely because they are confusable,
  // so a character from either side of a confusable pair can only have been a
  // mis-copy of the one we DO mint. Fold toward the alphabet: O/0 -> O is wrong
  // (0 is not in the alphabet), so both go to the letter we actually use.
  const folded = bare.replace(/0/g, 'O').replace(/1/g, 'I')
  // O and I are themselves not in the alphabet; they are only ever a mis-read of
  // D/Q (for O) or J (for I), which we cannot disambiguate. So a folded id that
  // still contains them is not recoverable - reject rather than guess wrong.
  if (/[OIL]/.test(folded)) return ''
  if (folded.length !== SHARE_ID_LENGTH) return ''
  return isShareId(folded) ? folded : ''
}

/** True when `value` is exactly a well-formed share id. */
export function isShareId(value: string | null | undefined): boolean {
  if (!value || value.length !== SHARE_ID_LENGTH) return false
  for (const ch of value.toUpperCase()) {
    if (!SHARE_ID_ALPHABET.includes(ch)) return false
  }
  return true
}

/**
 * Query keys accepted for the position, in precedence order.
 *
 * `t` is canonical: it matches ABS's own share route (`?t=`) and the
 * podcast/YouTube convention a recipient already knows. `pos` was the shape
 * this feature was first sketched with and may exist in hand-written links;
 * `start` is the obvious third guess. All are read, only `t` is ever written.
 * Key matching is case-insensitive, so `?Pos=` works too.
 */
const POSITION_KEYS = ['t', 'pos', 'start'] as const

/**
 * Read a position out of a query string, in seconds.
 *
 * Accepts a plain integer (`4210`) and a clock form (`1:10:10`, `70:10`), since
 * a human editing a link by hand is more likely to write the clock form they can
 * see on screen. Returns null when there is no usable position - which is
 * different from 0, "start at the beginning".
 */
export function parseSharePosition(
  query: Record<string, string | undefined> | string,
): number | null {
  // Core omits the DOM lib on purpose (see CLAUDE/README: no DOM, no Node), so
  // there is no URLSearchParams here. Parse the query string by hand; callers
  // that already hold parsed params pass the plain object instead.
  const params: Record<string, string> =
    typeof query === 'string' ? decodeQuery(query) : lowerKeys(query)

  const get = (key: string): string | undefined => params[key]

  for (const key of POSITION_KEYS) {
    const raw = get(key)?.trim()
    if (!raw) continue
    const seconds = parseClockOrSeconds(raw)
    if (seconds !== null) return seconds
  }
  return null
}

/** Query string (with or without the leading `?`) -> lower-cased keys. Values are
 *  percent-decoded, and `+` is treated as a space as in form encoding. */
function decodeQuery(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  const body = raw.startsWith('?') ? raw.slice(1) : raw
  if (!body) return out
  for (const pair of body.split('&')) {
    if (!pair) continue
    const eq = pair.indexOf('=')
    const key = (eq < 0 ? pair : pair.slice(0, eq)).toLowerCase()
    const value = eq < 0 ? '' : pair.slice(eq + 1)
    if (!key) continue
    out[key] = safeDecode(value.replace(/\+/g, ' '))
  }
  return out
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    // A stray '%' from a hand-edited link should not throw out the whole parse.
    return value
  }
}

function lowerKeys(obj: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of Object.keys(obj)) {
    const value = obj[key]
    if (value !== undefined) out[key.toLowerCase()] = value
  }
  return out
}

/** `4210` -> 4210. `1:10:10` -> 4210. `70:10` -> 4210. Anything else -> null. */
function parseClockOrSeconds(raw: string): number | null {
  if (/^\d+$/.test(raw)) return clampPosition(Number(raw))
  const parts = raw.split(':')
  if (parts.length < 2 || parts.length > 3) return null
  if (!parts.every((p) => /^\d+$/.test(p))) return null
  const nums = parts.map(Number)
  const seconds =
    nums.length === 3 ? nums[0] * 3600 + nums[1] * 60 + nums[2] : nums[0] * 60 + nums[1]
  return clampPosition(seconds)
}

/** Positions are whole, non-negative seconds. A bad one becomes 0, not an error:
 *  a malformed `t` should still open the book. */
export function clampPosition(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0
  return Math.floor(seconds)
}

/** Build a shareable URL. `origin` has no trailing slash (e.g.
 *  `https://app.hearthshelf.com`). Only ever writes `t`. */
export function buildShareUrl(
  origin: string,
  id: string,
  position?: number | null,
): string {
  const base = `${origin.replace(/\/+$/, '')}${shareLinkPath(id)}`
  if (position === null || position === undefined) return base
  const t = clampPosition(position);
  // t=0 is the default; emitting it is noise in a link people read.
  return t > 0 ? `${base}?t=${t}` : base
}

/** What a share URL carried. */
export interface ParsedShareUrl {
  id: string
  /** Seconds, or null when the link named no position. */
  position: number | null
}

/**
 * Pull the id and position out of a full URL or a bare path. Returns null when
 * this is not a share link at all, so a caller can hand it any pasted string.
 */
export function parseShareUrl(input: string | null | undefined): ParsedShareUrl | null {
  if (!input) return null
  const trimmed = input.trim()
  if (!trimmed) return null

  // No `new URL()` here - core has no DOM lib. Split by hand, which also means
  // a bare path, a scheme-relative URL and a `hearthshelf://` deep link all take
  // the same path through this function.
  let rest = trimmed
  const scheme = rest.indexOf('://')
  if (scheme >= 0) {
    const afterScheme = rest.slice(scheme + 3)
    const slash = afterScheme.indexOf('/')
    // An https URL has an authority, so the path starts at the first '/'. A
    // custom-scheme deep link (`hearthshelf://share/ABCD2345`) has NO authority:
    // its "host" is already the first path segment. Keeping the whole remainder
    // in that case is what makes app links resolve - dropping to the first '/'
    // would throw away the `share` segment and the id with it.
    if (slash < 0) {
      rest = afterScheme
    } else {
      const authority = afterScheme.slice(0, slash)
      // `share` as the authority means the scheme was a deep link, not a host.
      rest = authority.toLowerCase() === 'share' ? afterScheme : afterScheme.slice(slash)
    }
  }
  // Fragment is never meaningful for a share link; drop it before the query so a
  // `#` before `?` cannot smuggle a fake position.
  const hash = rest.indexOf('#')
  if (hash >= 0) rest = rest.slice(0, hash)

  const q = rest.indexOf('?')
  const path = q < 0 ? rest : rest.slice(0, q)
  const query = q < 0 ? '' : rest.slice(q)

  // Leading '/' optional: a deep link's path arrives as `share/<id>` with no
  // slash, an https URL as `/share/<id>`. `(?:^|/)` anchors it either way so a
  // path like `/not-share/x` still cannot match.
  const match = /(?:^|\/)share\/([^/?#]+)/i.exec(path)
  if (!match) return null
  const id = normalizeShareId(decodeURIComponent(match[1]))
  if (!id) return null
  return { id, position: parseSharePosition(query) }
}

/** The bibliographic facts a share link carries. Mirrors the control plane's
 *  public resolve response. No server id, no item id, by design. */
export interface SharedBook {
  id: string
  title: string
  author?: string | null
  narrator?: string | null
  asin?: string | null
  series?: string | null
  coverUrl?: string | null
  /** Whole book length in seconds, when the sharer knew it. */
  duration?: number | null
  /** Baked-in position from the link, in seconds. */
  startTime?: number | null
  /** The chapter the position falls in, resolved when the link was made. Display
   *  only - never used for seeking, since the recipient's edition may differ. */
  chapterTitle?: string | null
}

/**
 * Human text for a shared position: "1:10:10", or "Chapter 4 - 1:10:10" when the
 * sharer's chapter title came along. This is what makes the link read nicely
 * when it is pasted into a message.
 */
export function formatSharePosition(book: Pick<SharedBook, 'chapterTitle'>, position: number | null): string {
  if (position === null) return ''
  const clock = formatTimestamp(clampPosition(position))
  const chapter = book.chapterTitle?.trim()
  return chapter ? `${chapter} - ${clock}` : clock
}

/** The message body for a native share sheet. The URL is passed separately on
 *  platforms that take one, and appended by the caller where it is not. */
export function shareMessage(book: Pick<SharedBook, 'title' | 'author' | 'narrator'>): string {
  const author = book.author?.trim()
  const narrator = book.narrator?.trim()
  const by = author ? ` by ${author}` : ''
  const narr = narrator ? `, narrated by ${narrator}` : ''
  return `${book.title}${by}${narr}`
}

/**
 * Find the recipient's own copy of a shared book.
 *
 * ASIN first, because it is an identity rather than a guess; normalized
 * title+author second, for libraries whose metadata carries no ASIN. Same
 * precedence as `isOwnedExternalResult`, and deliberately built on the same
 * normalizers so that improving them fixes old share links too.
 *
 * Note we compute keys HERE rather than storing them: `ownedMatchKey` is
 * explicitly not a durable identity (see ownedMatch.ts), so a share row keeps
 * raw title/author and every resolution re-derives the key with today's rules.
 *
 * `items` should be the WHOLE library, not one query's hits - the scope mistake
 * ownedMatch.ts was written to fix.
 */
export function matchSharedBook<T extends OwnedBookLike>(
  book: Pick<SharedBook, 'title' | 'author' | 'asin'>,
  items: readonly T[],
): T | null {
  const wantAsin = (book.asin ?? '').trim().toLowerCase()
  if (wantAsin) {
    const byAsin = items.find((item) => (item.asin ?? '').trim().toLowerCase() === wantAsin)
    if (byAsin) return byAsin
  }
  const wantKey = ownedMatchKey(book.title, book.author)
  if (wantKey === '|') return null
  return items.find((item) => ownedMatchKey(item.title, item.author) === wantKey) ?? null
}

/** True when this library holds the shared book. Thin wrapper for call sites
 *  that only need the yes/no, built on the same index as the Request button. */
export function ownsSharedBook(
  book: Pick<SharedBook, 'title' | 'author' | 'asin'>,
  items: readonly OwnedBookLike[],
): boolean {
  const index = buildOwnedIndex(items)
  const asin = (book.asin ?? '').trim().toLowerCase()
  if (asin && index.asins.has(asin)) return true
  const key = ownedMatchKey(book.title, book.author)
  return key !== '|' && index.titleAuthor.has(key)
}
