// The finished-books list (GET /hs/completions) and the ways to correct it.
// The choices offered for a book, and what each says and sends, are decided here
// so the phone and both web apps fix the same problem the same way.

import type {
  HSCompletion,
  HSCompletionFixRequest,
  HSCompletionSort,
  HSCompletionView,
} from '../types/hs'

export interface CompletionsQuery {
  view?: HSCompletionView
  sort?: HSCompletionSort
  dir?: 'asc' | 'desc'
  /** Only books finished in this year. */
  year?: number | null
  limit?: number
  offset?: number
}

/** Query string for GET /hs/completions, with its leading "?". */
export function completionsQuery(q: CompletionsQuery): string {
  const parts = [`view=${q.view ?? 'counted'}`]
  if (q.sort) parts.push(`sort=${q.sort}`)
  if (q.dir) parts.push(`dir=${q.dir}`)
  if (q.year) parts.push(`year=${q.year}`)
  if (q.limit != null) parts.push(`limit=${q.limit}`)
  if (q.offset) parts.push(`offset=${q.offset}`)
  return `?${parts.join('&')}`
}

export const FINISHED_SORTS: { id: HSCompletionSort; label: string }[] = [
  { id: 'finished', label: 'Date finished' },
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
  { id: 'length', label: 'Length' },
]

/** The direction a sort starts in: newest and longest first, names A to Z. */
export function defaultFinishedDir(sort: HSCompletionSort): 'asc' | 'desc' {
  return sort === 'finished' || sort === 'length' ? 'desc' : 'asc'
}

export type FinishFixId = 'setDate' | 'fewer' | 'uncount' | 'count' | 'refinish' | 'unfinish'

export interface FinishFix {
  id: FinishFixId
  label: string
  /** Said once it worked. */
  done: string
  /** Asked first, for the one that cannot be undone. */
  confirm?: string
}

/** What can be done about one book in the list, most likely first. */
export function finishFixes(row: HSCompletion): FinishFix[] {
  // Finished once, but not marked finished now: usually a finished book that was
  // opened again, which clears the mark.
  if (row.stillFinished === false) {
    return [
      { id: 'refinish', label: 'Mark it finished again', done: 'Back on your finished list' },
      { id: 'unfinish', label: 'Remove it from this list', done: 'Removed' },
    ]
  }
  const unfinish: FinishFix = {
    id: 'unfinish',
    label: "I didn't finish this",
    done: 'Taken off your finished list',
    confirm: `"${row.title}" goes back to not started, and the date you finished it is lost.`,
  }
  if (row.counted === false) {
    return [{ id: 'count', label: 'Count it again', done: 'Counted again' }, unfinish]
  }
  const fixes: FinishFix[] = []
  if (row.duplicateGroup) {
    fixes.push({
      id: 'uncount',
      label: "Don't count this copy",
      done: 'This copy no longer counts',
    })
  }
  if (row.libraryItemId) {
    fixes.push({ id: 'setDate', label: 'Change when I finished it', done: 'Date changed' })
  }
  if (row.completions > 1) {
    fixes.push({
      id: 'fewer',
      label: `Count it as read ${row.completions - 1}x`,
      done: `Now counted as ${row.completions - 1}x`,
    })
  }
  if (!row.duplicateGroup) {
    fixes.push({ id: 'uncount', label: "Don't count this one", done: 'It no longer counts' })
  }
  fixes.push(unfinish)
  return fixes
}

/** The PATCH /hs/completions body for a fix. `finishedAt` is for 'setDate'. */
export function finishFixBody(
  row: HSCompletion,
  fix: FinishFixId,
  finishedAt?: number,
): HSCompletionFixRequest {
  const { mediaItemId } = row
  if (fix === 'fewer') return { mediaItemId, completions: row.completions - 1 }
  if (fix === 'setDate') return { mediaItemId, action: fix, finishedAt }
  return { mediaItemId, action: fix }
}

/** Media progress without the finishes set aside, for totals a client works out
 *  itself (the share card, Year in Review), so they match the Stats page. */
export function withoutUncounted<T extends { libraryItemId?: string }>(
  progress: T[] | null | undefined,
  uncounted: HSCompletion[],
): T[] {
  const skip = new Set(uncounted.map((r) => r.libraryItemId).filter(Boolean))
  return (progress ?? []).filter((p) => !p.libraryItemId || !skip.has(p.libraryItemId))
}
