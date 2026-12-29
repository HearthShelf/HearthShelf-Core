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

/** Which books a plugin works on by itself, and when. */
export interface HSPluginChoices {
  /** Books someone has listened to lately. */
  listening: boolean
  /** Books added after this was turned on. */
  future: boolean
  /** Every book it can do, now and later. */
  all: boolean
  /** Only work between these times (server time, "HH:MM"), or null for any time. */
  hours: { from: string; to: string } | null
}

export type HSAudioTextDevice = 'cpu' | 'gpu'

/** The server's NVIDIA graphics card, as far as Audio to text is concerned. */
export interface HSGraphicsCard {
  name: string
  /** Why it cannot be used right now, or null when it can. */
  problem: 'driver' | 'too_small' | 'busy' | 'failed' | null
}

/** How an admin wants Audio to text to work. Books an admin asks for by hand do not
 *  wait for the hours. */
export interface HSAudioTextSettings extends HSPluginChoices {
  atOnce: number
  /** What does the work. `auto` is the graphics card when there is a usable one. */
  device: 'auto' | HSAudioTextDevice
  /** Delete the ebook we made once the library has a real EPUB for that book. */
  replace: boolean
}

/** How much of the server's processor a plugin may use. */
export type HSProcessorShare = 'quarter' | 'half' | 'all'

export interface HSReadAlongSettings extends HSPluginChoices {
  processor: HSProcessorShare
}

export interface HSBookTotals {
  books: number
  /** Length of the audio, in hours. */
  hours: number
}

export interface HSAudioTextStatus {
  settings: HSAudioTextSettings
  /** What does the work with these settings. Missing on servers without the choice. */
  device?: HSAudioTextDevice
  /** Null when the server sees no NVIDIA card. */
  card?: HSGraphicsCard | null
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
  /** The same for Read with audio. */
  readAlong?: HSReadAlongStatus
}

export interface HSReadAlongStatus {
  settings: HSReadAlongSettings
  /** What the settings above still leave to do. Null while it is being counted. */
  waiting: HSBookTotals | null
  /** The time on the server now, "HH:MM". */
  serverTime: string
}

/** Something a plugin did with a book (GET /hs/plugins/:id/history). */
export interface HSPluginEvent {
  /** Milliseconds, or null for books done before there was a history. */
  at: number | null
  id: string
  title: string
  what: 'ready' | 'failed' | 'paused' | 'interrupted' | 'replaced'
  /** How long it worked on the book this time. */
  minutes?: number
  /** For `failed`. */
  reason?: string
  /** For `paused` and `interrupted`: how far it had got. */
  percent?: number
}

export interface HSPluginHistory {
  /** Newest first. */
  events: HSPluginEvent[]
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
