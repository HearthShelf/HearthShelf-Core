// Plugins: features an admin adds to a HearthShelf server with one click
// (/hs/plugins on the backend, admin only).

export type HSPluginId = 'read-along' | 'audio-text'
export type HSPluginAction = 'add' | 'retry' | 'remove'

export interface HSPluginProgress {
  phase: 'downloading' | 'checking' | 'syncing'
  percent?: number | null
  title?: string
  step?: 'preparing' | 'listening' | 'matching' | 'saving'
  /** Books still to do, including this one. */
  left?: number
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
