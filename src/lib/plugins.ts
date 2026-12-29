// What plugins are called and how they are described, the same in every app.

import type {
  HSPluginId,
  HSPluginProgress,
  HSPluginStatus,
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
      'It works through your library in the background, starting with books people are reading now. Your book files are never changed.',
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
    what: 'Makes an ebook for audiobooks that do not have one, by listening to them. Some names will be spelled wrong.',
    adding:
      "It starts with books people listened to in the last month. For any other book, use Make an ebook on the book's page. Each ebook is saved as a new file next to the audiobook. A long book can take an hour or more.",
    readyNote:
      "For any other book, use Make an ebook on the book's page. Add Read with audio as well to have the words light up as they are read.",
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
