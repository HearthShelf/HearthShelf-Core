// A shareable listening recap for a week, a month or a year ("year in review").
// Pure: callers pass ABS's per-day seconds (`/api/me/listening-stats` `days`,
// which covers every session and includes today) and the finish dates from
// `/api/me` media progress. Every client draws the card itself.

import { dayKey } from './stats.ts'

export type RecapKind = 'week' | 'month' | 'year'

export interface RecapPeriod {
  kind: RecapKind
  /** First local day included (midnight). */
  start: Date
  /** Last local day included (midnight). */
  end: Date
  /** Heading for the card, e.g. "2026", "December 2026", "This week". */
  label: string
}

export interface RecapFinishedBook {
  libraryItemId: string
  /** Epoch ms. */
  finishedAt: number
}

export interface ListeningRecap {
  period: RecapPeriod
  seconds: number
  activeDays: number
  /** Longest run of consecutive listening days inside the period. */
  longestStreak: number
  /** Best day of the week by total time, e.g. "Sunday". null with no listening. */
  favouriteWeekday: string | null
  /** Busiest month by total time ("March"). Year recaps only. */
  busiestMonth: string | null
  /** Biggest single day: its key ('YYYY-MM-DD') and seconds. */
  biggestDay: { date: string; seconds: number } | null
  booksFinished: number
  /** Books finished in the period, newest first. */
  finishedItemIds: string[]
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** The period a recap covers, ending today: the calendar year or month so far,
 *  or the last 7 days. */
export function recapPeriod(kind: RecapKind, now: Date): RecapPeriod {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (kind === 'year') {
    return { kind, start: new Date(now.getFullYear(), 0, 1), end, label: String(now.getFullYear()) }
  }
  if (kind === 'month') {
    return {
      kind,
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end,
      label: `${MONTHS[now.getMonth()]} ${now.getFullYear()}`,
    }
  }
  return {
    kind,
    start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6),
    end,
    label: 'This week',
  }
}

export function buildRecap(
  byDay: Record<string, number> | null | undefined,
  finished: RecapFinishedBook[],
  period: RecapPeriod,
): ListeningRecap {
  const days = byDay ?? {}
  let seconds = 0
  let active = 0
  let streak = 0
  let longestStreak = 0
  let biggestDay: ListeningRecap['biggestDay'] = null
  const weekday = new Array<number>(7).fill(0)
  const month = new Array<number>(12).fill(0)

  for (
    let d = new Date(period.start);
    d <= period.end;
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  ) {
    const key = dayKey(d)
    const sec = days[key] ?? 0
    if (sec > 0) {
      seconds += sec
      active++
      streak++
      if (streak > longestStreak) longestStreak = streak
      weekday[d.getDay()] += sec
      month[d.getMonth()] += sec
      if (!biggestDay || sec > biggestDay.seconds) biggestDay = { date: key, seconds: sec }
    } else {
      streak = 0
    }
  }

  const startMs = period.start.getTime()
  const endMs = new Date(
    period.end.getFullYear(),
    period.end.getMonth(),
    period.end.getDate() + 1,
  ).getTime()
  const inPeriod = finished
    .filter((b) => b.finishedAt >= startMs && b.finishedAt < endMs)
    .sort((a, b) => b.finishedAt - a.finishedAt)
  const finishedItemIds = [...new Set(inPeriod.map((b) => b.libraryItemId))]

  return {
    period,
    seconds,
    activeDays: active,
    longestStreak,
    favouriteWeekday: seconds > 0 ? WEEKDAYS[argMax(weekday)] : null,
    busiestMonth: period.kind === 'year' && seconds > 0 ? MONTHS[argMax(month)] : null,
    biggestDay,
    booksFinished: finishedItemIds.length,
    finishedItemIds,
  }
}

/** Finished books from `/api/me` media progress, in the shape buildRecap takes. */
export function finishedFromProgress(
  progress:
    | Array<{
        libraryItemId?: string
        isFinished?: boolean
        finishedAt?: number | null
        episodeId?: string | null
      }>
    | null
    | undefined,
): RecapFinishedBook[] {
  const out: RecapFinishedBook[] = []
  for (const p of progress ?? []) {
    if (p.isFinished && p.libraryItemId && !p.episodeId && typeof p.finishedAt === 'number')
      out.push({ libraryItemId: p.libraryItemId, finishedAt: p.finishedAt })
  }
  return out
}

/** "123 hours", "45 minutes": the headline number on a recap card. */
export function recapHeadline(seconds: number): { value: string; unit: string } {
  const hours = seconds / 3600
  if (hours >= 10) return { value: String(Math.round(hours)), unit: 'hours' }
  if (hours >= 1)
    return { value: hours.toFixed(1).replace(/\.0$/, ''), unit: hours < 1.05 ? 'hour' : 'hours' }
  const minutes = Math.round(seconds / 60)
  return { value: String(minutes), unit: minutes === 1 ? 'minute' : 'minutes' }
}

function argMax(values: number[]): number {
  let best = 0
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i
  return best
}
