// Plugins: features an admin adds to a HearthShelf server with one click
// (/hs/plugins on the backend, admin only).

export type HSPluginId = 'read-along' | 'audio-text'
export type HSPluginAction = 'add' | 'retry' | 'remove'

export interface HSPluginBook {
  id: string
  title: string
  step: 'preparing' | 'listening' | 'matching' | 'saving'
  percent: number | null
}

export interface HSPluginProgress {
  phase: 'downloading' | 'checking' | 'syncing'
  percent?: number | null
  title?: string
  step?: 'preparing' | 'listening' | 'matching' | 'saving'
  /** Books still to do, including this one. */
  left?: number
  /** Every book being worked on, when a plugin can do several at once. */
  books?: HSPluginBook[]
}

/** How an admin wants Audio to text to work. */
export interface HSAudioTextSettings {
  /** Books someone has listened to lately. */
  listening: boolean
  /** Books added after this was turned on. */
  future: boolean
  /** Every audiobook without an ebook, now and later. */
  all: boolean
  /** Only work between these times (server time, "HH:MM"), or null for any time.
   *  Books an admin asks for by hand do not wait. */
  hours: { from: string; to: string } | null
  atOnce: number
  /** Delete the ebook we made once the library has a real EPUB for that book. */
  replace: boolean
}

export interface HSBookTotals {
  books: number
  /** Length of the audio, in hours. */
  hours: number
}

export interface HSAudioTextStatus {
  settings: HSAudioTextSettings
  /** The most books this server has the memory and processor for at once. */
  maxAtOnce: number
  /** Convert all was pressed and is not finished. */
  convertingAll: boolean
  /** What the settings above still leave to do. Null while it is being counted. */
  waiting: HSBookTotals | null
  /** Every audiobook that could still be converted. */
  possible: HSBookTotals | null
  /** Hours of audio done per hour of work, once measured. */
  speed: number | null
  /** The time on the server now, "HH:MM". */
  serverTime: string
}

export interface HSPluginStatus {
  id: HSPluginId
  enabled: boolean
  unsupported: 'platform' | 'image_outdated' | null
  downloadBytes: number
  toolVersion: string
  /** Speech models in use. Their licences require the credit to be shown. */
  models: { name: string; by: string; license: string; changed: boolean }[]
  running: boolean
  progress: HSPluginProgress | null
  error: string | null
  ready: number
  failed: { id: string; title: string; reason: string }[]
  /** Only for Audio to text, and only from servers that have these settings. */
  audioText?: HSAudioTextStatus
}

export interface HSPluginsResponse {
  plugins: HSPluginStatus[]
}

/** How Audio to text is getting on with one book. */
export interface HSWrittenBookStatus {
  enabled: boolean
  status: 'asked' | 'working' | 'ready' | 'failed' | null
  reason: string | null
  percent: number | null
}
