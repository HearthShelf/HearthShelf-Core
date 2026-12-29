// What plugins are called and how they are described, the same in every app.

import type {
  HSAudioTextSettings,
  HSAudioTextStatus,
  HSBookTotals,
  HSPluginBook,
  HSPluginChoices,
  HSPluginEvent,
  HSPluginId,
  HSPluginProgress,
  HSPluginStatus,
  HSReadAlongSettings,
  HSReadAlongStatus,
  HSWrittenBookStatus,
} from '../types/plugins.ts'

export interface PluginAbout {
  name: string
  icon: string
  what: string
  /** Shown before adding, after the download size. */
  adding: string
  readyNote: string
  removing: string
  program: { name: string; url: string; license: string }
}

export const PLUGIN_ABOUT: Record<HSPluginId, PluginAbout> = {
  'read-along': {
    name: 'Read with audio',
    icon: 'auto_stories',
    what: 'Follow the words on the page as the narrator reads them. For books that have both an EPUB and an audiobook.',
    adding:
      'It works through your library in the background, starting with books people are reading now. You can narrow that down once it is added. Your book files are never changed.',
    readyNote: 'Open one in the reader while it plays. New books are picked up within the hour.',
    removing: 'New books will no longer be matched. Books that are already done keep working.',
    program: {
      name: 'Storyteller aligner',
      url: 'https://gitlab.com/storyteller-platform/storyteller',
      license: 'GPL-3.0',
    },
  },
  'audio-text': {
    name: 'Audio to text',
    icon: 'edit_note',
    what: 'Makes an ebook for audiobooks that do not have one, by listening to them. In our tests on 12 books, about 96% of the words matched the published ebook. Some names will be spelled wrong.',
    adding:
      'It starts with books people listened to in the last month, and you can choose more once it is added. Each ebook is saved as a new file next to the audiobook. A long book can take an hour or more.',
    readyNote:
      "To do one book now, use Make an ebook on the book's page. Add Read with audio as well to have the words light up as they are read.",
    removing: 'No new ebooks will be made. The ones already in your library stay there.',
    program: {
      name: 'sherpa-onnx',
      url: 'https://github.com/k2-fsa/sherpa-onnx',
      license: 'Apache-2.0',
    },
  },
}

const books = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`

export const pluginReadyText = (plugin: Pick<HSPluginStatus, 'id' | 'ready'>) =>
  `${books(plugin.ready)} ${plugin.id === 'audio-text' ? 'written' : 'ready'}`

const STEPS = {
  preparing: 'Opening the book',
  listening: 'Listening to the recording',
  matching: 'Matching it to the page',
  saving: 'Saving the ebook',
}

/** What a running plugin is doing, as a heading and a line under it. */
export function pluginProgressText(progress: HSPluginProgress | null): {
  title: string
  detail: string
} {
  if (progress?.phase === 'downloading') {
    return { title: 'Downloading', detail: 'This happens once.' }
  }
  if (progress?.phase === 'syncing') {
    return {
      title: progress.title ?? '',
      detail: `${STEPS[progress.step ?? 'preparing']}. ${books(progress.left ?? 1)} left, including this one.`,
    }
  }
  return { title: 'Looking for books', detail: 'Checking your library.' }
}

const BOOK_FAILURES: Record<string, string> = {
  no_match: 'The ebook and the recording are not the same text',
  language: 'Only English books work for now',
  ebook: 'The ebook could not be opened (it may be copy-protected)',
  audio: 'The audio files could not be read',
  no_speech: 'Hardly any speech was heard in the recording',
  loose_file: 'The audiobook needs a folder of its own to put the ebook in',
  not_writable: "The ebook could not be saved in the book's folder",
  not_shown: 'The ebook was saved, but AudiobookShelf has not picked it up',
}

/** Why a plugin could not do a book. */
export const pluginFailureText = (reason: string | null) =>
  BOOK_FAILURES[reason ?? ''] ?? 'Something went wrong while working on it'

const took = (minutes: number | undefined) => {
  if (minutes === undefined) return ''
  if (minutes < 1) return ' in under a minute'
  if (minutes < 90) return ` in ${count(Math.round(minutes), 'minute')}`
  return ` in ${count(Math.round(minutes / 6) / 10, 'hour')}`
}

/** What happened to a book, for a plugin's history. */
export function pluginEventText(plugin: HSPluginId, event: HSPluginEvent): string {
  const upTo = event.percent !== undefined ? ` at ${event.percent}%` : ''
  switch (event.what) {
    case 'ready':
      return `${plugin === 'audio-text' ? 'Ebook written' : 'Ready to read along'}${took(event.minutes)}`
    case 'failed':
      return pluginFailureText(event.reason ?? null)
    case 'paused':
      return `Paused${upTo}. Goes on from there`
    case 'interrupted':
      return `Interrupted by a restart${upTo}`
    case 'replaced':
      return 'The real ebook arrived and took its place'
  }
}

const ACTION_ERRORS: Record<string, string> = {
  no_library_access:
    'HearthShelf could not get access to your library. Sign out, sign back in as an admin, and try again.',
  still_stopping: 'It is still stopping. Try again in a moment.',
}

/** Why adding, retrying or removing did not work, from the server's error code. */
export const pluginActionErrorText = (code: string) =>
  ACTION_ERRORS[code] ?? 'That did not work. Try again in a moment.'

/** The label of the "Make an ebook" button. */
export function writtenBookLabel({ status, percent }: HSWrittenBookStatus): string {
  if (status === 'asked') return 'Ebook is waiting its turn'
  if (status === 'working') return `Making an ebook${percent != null ? ` ${percent}%` : ''}`
  return 'Make an ebook'
}

/** One line for a book among several being worked on. */
export const pluginBookText = (book: HSPluginBook) =>
  `${STEPS[book.step]}${book.percent != null ? `, ${book.percent}%` : ''}`

// --- settings -----------------------------------------------------------------

export const AUDIO_TEXT_MOST_AT_ONCE = 4

export const AUDIO_TEXT_DEFAULTS: HSAudioTextSettings = {
  listening: true,
  future: false,
  all: false,
  hours: null,
  atOnce: 1,
  device: 'auto',
  replace: true,
}

export const READ_ALONG_DEFAULTS: HSReadAlongSettings = {
  listening: true,
  future: true,
  all: true,
  hours: null,
  processor: 'all',
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

const fieldsOf = (patch: unknown) =>
  (typeof patch === 'object' && patch !== null ? patch : {}) as Record<string, unknown>

function applyChoices<T extends HSPluginChoices>(current: T, p: Record<string, unknown>): T {
  const next = { ...current }
  for (const key of ['listening', 'future', 'all'] as const) {
    if (typeof p[key] === 'boolean') next[key] = p[key]
  }
  if (p.hours === null) next.hours = null
  else if (typeof p.hours === 'object') {
    const { from, to } = p.hours as Record<string, unknown>
    if (typeof from === 'string' && typeof to === 'string' && CLOCK.test(from) && CLOCK.test(to)) {
      next.hours = { from, to }
    }
  }
  return next
}

/** `current` with whatever in `patch` is usable. Anything else is ignored. */
export function applyAudioTextSettings(
  current: HSAudioTextSettings,
  patch: unknown,
): HSAudioTextSettings {
  const p = fieldsOf(patch)
  const next = applyChoices(current, p)
  if (typeof p.replace === 'boolean') next.replace = p.replace
  if (p.device === 'auto' || p.device === 'cpu' || p.device === 'gpu') next.device = p.device
  if (typeof p.atOnce === 'number' && Number.isInteger(p.atOnce)) {
    next.atOnce = Math.min(AUDIO_TEXT_MOST_AT_ONCE, Math.max(1, p.atOnce))
  }
  return next
}

/** The same for Read with audio. */
export function applyReadAlongSettings(
  current: HSReadAlongSettings,
  patch: unknown,
): HSReadAlongSettings {
  const p = fieldsOf(patch)
  const next = applyChoices(current, p)
  if (p.processor === 'quarter' || p.processor === 'half' || p.processor === 'all') {
    next.processor = p.processor
  }
  return next
}

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))

/** Minutes a day the hours allow. The same time twice means all day. */
const openMinutes = (hours: HSAudioTextSettings['hours']) =>
  hours ? (minutes(hours.to) - minutes(hours.from) + 1440) % 1440 || 1440 : 1440

/** Whether work may go on at `now` ("HH:MM"). Hours can run past midnight. */
export function withinHours(hours: HSAudioTextSettings['hours'], now: string): boolean {
  if (!hours) return true
  return (minutes(now) - minutes(hours.from) + 1440) % 1440 < openMinutes(hours)
}

/** Minutes from `now` until work may start. 0 when it already may. */
export function minutesUntilOpen(hours: HSAudioTextSettings['hours'], now: string): number {
  if (!hours || withinHours(hours, now)) return 0
  return (minutes(hours.from) - minutes(now) + 1440) % 1440
}

const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`

/** "412 books, 3,900 hours of audio". */
export const bookTotalsText = ({ books: n, hours }: HSBookTotals) =>
  `${count(n, 'book')}, ${count(Math.max(1, Math.round(hours)), 'hour')} of audio`

/** Roughly how long that much audio takes with these settings, or null before the
 *  server has been timed. */
export function audioTextTimeText(
  totals: HSBookTotals,
  { speed, settings }: Pick<HSAudioTextStatus, 'speed' | 'settings'>,
): string | null {
  if (!speed || !totals.books) return null
  const work = totals.hours / speed
  const days = work / (openMinutes(settings.hours) / 60)
  if (days >= 1.5) return `about ${count(Math.round(days), 'day')}`
  if (settings.hours && days > 1) return 'about 2 days'
  return work < 1 ? 'less than an hour' : `about ${count(Math.round(work), 'hour')}`
}

const CARD_PROBLEMS = {
  driver: 'its driver is too old',
  too_small: 'it has too little memory',
  busy: 'other programs are using most of its memory',
  failed: 'it did not work last time. It is tried again within the hour',
}

/** One line about what does the work, and why. */
export function audioTextDeviceText({
  settings,
  device,
  card,
}: Pick<HSAudioTextStatus, 'settings' | 'device' | 'card'>): string {
  if (device === 'gpu' && card && !card.problem) {
    return `Using the GPU (${card.name}), one book at a time. Many times faster than the CPU.`
  }
  if (settings.device === 'cpu') {
    return card
      ? `Using the CPU. This server also has a GPU (${card.name}).`
      : 'Using the CPU.'
  }
  const why = card
    ? `The GPU (${card.name}) cannot be used right now: ${CARD_PROBLEMS[card.problem ?? 'failed']}.`
    : 'No NVIDIA GPU was found. HearthShelf has to be given access to it.'
  return settings.device === 'gpu'
    ? `${why} Books wait until it can.`
    : `${why} Using the CPU.`
}

/** "703 MB" or "3.0 GB", for what a plugin downloads. */
export const pluginSizeText = (bytes: number) =>
  bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`

/** What a plugin is up to while it is not working on a book. */
export function pluginIdleText(status: HSAudioTextStatus | HSReadAlongStatus): string | null {
  if (!status.waiting) return null
  if (!status.waiting.books) return 'Nothing waiting.'
  const { hours } = status.settings
  const waiting = `${bookTotalsText(status.waiting)} waiting.`
  if (hours && !withinHours(hours, status.serverTime)) return `${waiting} Starts at ${hours.from}.`
  return waiting
}
