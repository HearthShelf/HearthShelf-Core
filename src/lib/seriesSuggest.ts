// "You seem to like this series - follow it?"
//
// When a reader has finished several books in a series they do not follow, the
// server puts one suggestion in their notification tray (and lists it under
// Recommendations on the Following page). Yes follows the series, so new books
// in it notify; No (or X) records that they declined, and that series is never
// suggested again - not in the tray, not on the Following page.
//
// The notification kind and the NotifyType are the same word on purpose, like
// 'rating', so the delivery-prefs lookup and the inbox row cannot drift apart.

import type { HSSubscriptionCreate } from '../types/hs.ts'

/** notifications.kind (and NotifyType) for a series-follow suggestion. */
export const SERIES_SUGGEST_NOTIFICATION_KIND = 'seriesSuggest'

/** Finished books in one series before it is suggested. */
export const SERIES_SUGGEST_MIN_FINISHED = 3

/** One suggested series. Also the `data` blob of a seriesSuggest notification,
 *  so the tray can follow straight from the row without a second lookup. */
export interface HSSeriesSuggestion {
  /** ABS series id - what a decline is keyed by and what the series page opens. */
  absSeriesId: string
  /** Audible series ASIN - what a series follow keys on. Only series that have
   *  one are ever suggested, since there would be nothing to follow without it. */
  seriesAsin: string
  seriesTitle: string
  author?: string
  /** A representative cover (the newest book in the series). */
  coverArtUrl?: string
  /** How many books in the series this reader has finished. */
  finishedCount: number
}

/** GET /hs/series-suggestions response. */
export interface HSSeriesSuggestionsResponse {
  suggestions: HSSeriesSuggestion[]
}

/** POST /hs/series-suggestions/dismiss body. */
export interface HSSeriesSuggestionDismiss {
  absSeriesId: string
}

/** Tray row title. */
export function seriesSuggestTitle(seriesTitle: string): string {
  return `You seem to like ${seriesTitle}`
}

/** Tray row body: says why, then asks. */
export function seriesSuggestBody(finishedCount: number): string {
  return `You've finished ${finishedCount} books in this series. Follow it to hear when a new one comes out?`
}

/** Short reason line for the Recommendations list. */
export function seriesSuggestReason(s: HSSeriesSuggestion): string {
  const books = `${s.finishedCount} books finished`
  return s.author ? `${s.author} - ${books}` : books
}

/** The follow request a Yes sends. Same shape the Follow series button sends,
 *  plus the ABS series id so the library can match the follow by id. */
export function seriesSuggestionFollow(s: HSSeriesSuggestion): HSSubscriptionCreate {
  return {
    kind: 'series',
    seriesAsin: s.seriesAsin,
    absSeriesId: s.absSeriesId,
    title: s.seriesTitle,
    seriesTitle: s.seriesTitle,
    author: s.author,
    coverArtUrl: s.coverArtUrl,
  }
}

/** Read a notification's `data` as a suggestion, or null when it is not one
 *  (a row written by a newer or older server with a different shape). */
export function asSeriesSuggestion(data: unknown): HSSeriesSuggestion | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (typeof d.absSeriesId !== 'string' || !d.absSeriesId) return null
  if (typeof d.seriesAsin !== 'string' || !d.seriesAsin) return null
  if (typeof d.seriesTitle !== 'string' || !d.seriesTitle) return null
  return {
    absSeriesId: d.absSeriesId,
    seriesAsin: d.seriesAsin,
    seriesTitle: d.seriesTitle,
    author: typeof d.author === 'string' && d.author ? d.author : undefined,
    coverArtUrl: typeof d.coverArtUrl === 'string' && d.coverArtUrl ? d.coverArtUrl : undefined,
    finishedCount: Number.isFinite(Number(d.finishedCount)) ? Number(d.finishedCount) : 0,
  }
}
