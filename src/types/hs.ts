// Canonical request/response shapes for the HearthShelf-native `/hs/*` API - the
// features ABS has no concept of, served by the HearthShelf backend
// (HearthShelf/server/routes/*). This is the single source of truth: no consumer
// repo should hand-roll these. Verified against the backend route handlers.
//
// See docs/architecture.md for how clients reach `/hs/*` (through a HearthShelf
// host) and docs/abs-api-reference.md for the ABS surface. Endpoint PATHS are in
// src/lib/absEndpoints.ts (HS_ENDPOINTS).
//
// Conventions:
// - Every error body is HSErrorResponse `{ error: string, ... }`.
// - Secrets (API keys, tokens) are write-only: requests accept them, responses
//   expose only boolean presence flags (`hasKey`, `configured`, ...).
// - `env` lock maps mean a field is pinned by an environment variable and is
//   read-only in the admin UI.
// - Some `/hs` routes are thin proxies (RMAB, Audplexus) or forward control-plane
//   JSON (hosted pairing); those bodies are upstream-owned and typed as opaque
//   named aliases - do NOT invent fields for them.

import type { DiscoverSummary, DiscoverCandidate } from '../lib/discover'

// --- Common ---------------------------------------------------------------

/** Every `/hs/*` error response. Some carry extra fields (see specific types). */
export interface HSErrorResponse {
  error: string
  detail?: string
}

/** Generic success ack used by DELETE/action routes. */
export interface HSOkResponse {
  ok: true
}

/** Response from image PUT routes (narrator photo, avatar). `version` bumps each
 *  upload for cache-busting (`?v=`). */
export interface HSImageUploadResponse {
  ok: true
  version: number
}

/** Rate-limit period for QuestGiver/AI limits. */
export type HSRatePeriod = 'hour' | 'day' | 'week' | 'month'

/** The runtime deployment mode of a HearthShelf host. */
export type HSMode = 'slim' | 'aio' | 'hosted'

// --- Runtime (GET /hs/runtime) --------------------------------------------
// Read by every client at boot to route onboarding vs login. Unauthenticated.

export interface HSRuntimeInfo {
  mode: HSMode
  absInitialized: boolean
  paired: boolean
  onboarded: boolean
  publicUrl: string | null
  controlPlaneUrl: string
  serviceUsername: string | null
  serverName: string | null
  serverId: string
  hsVersion: string | null
  absVersion?: string | null
  // AIO first-run only: whether the wizard can offer "Restore from backup"
  // (ABS is up and has no root yet). False on slim/hosted and on a set-up box.
  restoreAvailable?: boolean
  // Whether a paired box offers its "Sign in with HearthShelf" button. Admins
  // turn it off to run purely on ABS logins while staying paired. Optional, and
  // absent means enabled, so a box on an older build keeps its button.
  hostedLoginEnabled?: boolean
}

// The honest outcome summary the restore-from-backup onboarding path returns,
// so the wizard states exactly what was and wasn't restored (never overstating).
export interface RestoreSummary {
  absRestored: boolean
  hsRestored: boolean
  hsFresh: boolean
  userCount: number | null
  warnings: string[]
  reconcile: {
    serviceRootMissing: boolean
    missingServiceIds: string[]
    connectionsRewritten: number
    items: { referenced: number; sampled: number; matched: number; zeroMatch: boolean }
    needsAttention: boolean
  } | null
}

// --- QuestGiver (/hs/questgiver/*) ----------------------------------------

/** GET /hs/questgiver/config - public feature status + the caller's rate state. */
export interface HSQuestGiverConfig {
  featureEnabled: boolean
  discoverEnabled: boolean
  enabled: boolean
  provider: string | null
  model: string | null
  limit: number | null
  remaining: number | null
  period: HSRatePeriod | null
}

/** Which QuestGiver admin-config fields are pinned by env (read-only in UI). */
export interface HSQuestGiverConfigEnvLocks {
  provider: boolean
  model: boolean
  apiKey: boolean
  baseUrl: boolean
  limit: boolean
  enabled: boolean
  discoverEnabled: boolean
}

/** GET/PUT /hs/questgiver/admin/config response. Never leaks the API key. */
export interface HSQuestGiverAdminConfig {
  provider: string | null
  model: string | null
  baseUrl: string | null
  limit: string
  enabled: boolean
  discoverEnabled: boolean
  hasKey: boolean
  validProviders: string[]
  env: HSQuestGiverConfigEnvLocks
}

/** PUT /hs/questgiver/admin/config body (partial patch; env-pinned fields ignored). */
export interface HSQuestGiverAdminConfigUpdate {
  provider?: string
  model?: string
  apiKey?: string
  baseUrl?: string
  limit?: string
  enabled?: boolean
  discoverEnabled?: boolean
}

/** POST /hs/questgiver/recommend body. `prompt` must be length >= 10. */
export interface HSQuestGiverRecommendRequest {
  prompt: string
}

/** POST /hs/questgiver/recommend success response. */
export interface HSQuestGiverRecommendResponse {
  intro: string
  picks: HSQuestGiverPick[]
  newPicks: HSQuestGiverPick[]
  engine: 'ai'
  remaining: number | null
  limit: number | null
}

/** A recommendation pick. `newPicks` entries additionally carry
 *  title/author/genre/hours (see core QgNewPick). */
export interface HSQuestGiverPick {
  id: string
  reason: string
}

/** 429 body when the AI rate limit is hit. */
export interface HSRateLimitedResponse {
  error: 'rate_limited'
  limit: number | null
  remaining: number
  period: HSRatePeriod | null
}

/** A saved QuestGiver session. The backend only stamps `id` and reads `label`;
 *  the rest of the body is client-defined and round-tripped verbatim. */
export interface HSQuestGiverRun {
  id: string
  label?: string
  [key: string]: unknown
}

/** GET/POST /hs/questgiver/runs response (newest-first, max 30). */
export interface HSQuestGiverRunsResponse {
  runs: HSQuestGiverRun[]
}

// --- Ratings (/hs/ratings) ------------------------------------------------
// The user's own 1-5 star rating for a book. HearthShelf-side only: ABS has no
// user-rating concept at all (ABSBookMetadataDetail.rating is a scraped
// COMMUNITY rating we only read, and ABSItemMetadataPatch has no rating field).
//
// Deliberately its own domain rather than part of Discover feedback: ratings are
// a site-wide property of a book, and /hs/discover/* is gated behind the Discover
// feature flag.

/** The user's ratings, keyed by rating key (see ratingKeyForItem). Values 1-5. */
export type HSRatingMap = Record<string, number>

/** GET/PUT /hs/ratings response. */
export interface HSRatingsResponse {
  ratings: HSRatingMap
}

/** PUT /hs/ratings body. `rating: null` clears the rating. */
export interface HSRatingRequest {
  itemKey: string
  rating: number | null
}

export const HS_RATING_MIN = 1
export const HS_RATING_MAX = 5

// --- Discover (/hs/discover/*) --------------------------------------------

export type HSDiscoverVote = 'like' | 'dislike' | 'not_interested'

export interface HSDiscoverFeedback {
  vote?: HSDiscoverVote
}

/** Keyed by item/candidate id; entries with no vote are absent. */
export type HSDiscoverFeedbackMap = Record<string, HSDiscoverFeedback>

/** GET/POST /hs/discover/feedback response. */
export interface HSDiscoverFeedbackResponse {
  feedback: HSDiscoverFeedbackMap
}

/** POST /hs/discover/feedback body. */
export interface HSDiscoverFeedbackRequest {
  itemKey: string
  vote?: HSDiscoverVote | null
}

export interface HSDiscoverPopularItem {
  itemId: string
  finishedBy: number
  inProgressBy: number
}

/** GET /hs/discover/popular response. `items` is [] for non-admin callers. */
export interface HSDiscoverPopularResponse {
  items: HSDiscoverPopularItem[]
}

export type HSDiscoverEngine = 'ai' | 'heuristic' | 'none'

/** A monthly-shelf pick referencing a candidate id with a one-line reason. */
export interface HSDiscoverPick {
  id: string
  reason: string
}

/** GET/POST /hs/discover response - the monthly shelf (generate-once, cached). */
export interface HSDiscoverShelf {
  month: string
  engine: HSDiscoverEngine
  intro: string
  picks: HSDiscoverPick[]
}

/** POST /hs/discover body (ignored if a shelf is already cached this month).
 *  Reuses the core Discover logic types. */
export interface HSDiscoverGenerateRequest {
  summary?: DiscoverSummary
  candidates: DiscoverCandidate[]
}

// --- Finished books (/hs/finished-books/*) --------------------------------
// The caller's personal reading-history store. NOT the social "finished by N
// people" feature (that's HSFinishedByUser in social.ts) - do not conflate.

export type HSFinishedBookSource = 'abs' | 'goodreads' | 'hardcover'

export interface HSFinishedBook {
  id: string
  source: HSFinishedBookSource
  libraryItemId: string | null
  title: string
  author: string | null
  isbn: string | null
  dateFinished: string | null
  hardcoverBookId: string | null
  hardcoverSyncedAt: number | null
  /** ms epoch when this finish was written back into ABS's mediaProgress (so it
   * counts toward the ABS-derived stats page), or null if not yet backfilled. */
  absSyncedAt: number | null
  createdAt: number
  updatedAt: number
}

/** GET /hs/finished-books response. */
export interface HSFinishedBooksResponse {
  books: HSFinishedBook[]
}

/**
 * One finished book (GET /hs/completions).
 *
 * Distinct from HSFinishedBook above, which is the import/sync record. The rows
 * are the books the Stats numbers count, plus `completions` from HearthShelf's
 * own durable counter: how many times the book has been finished, which ABS
 * cannot answer at all (it overwrites a single finishedAt on a re-finish).
 *
 * The optional fields are absent on servers from before the list could be
 * sorted and corrected; so are the response's `counts` and `years`.
 */
export interface HSCompletion {
  /** '' when the book has left the library: it still counts, but there is no
   *  page to open. */
  libraryItemId: string
  /** ABS books.id - the key book_completions is stored under, and the only id a
   *  correction can be addressed by. The row is otherwise navigated by
   *  libraryItemId, so both travel. */
  mediaItemId: string
  title: string
  author: string
  durationSec: number
  /** Times finished. 1 is a normal finish; >1 is a re-read/re-listen. */
  completions: number
  /** ms epoch of the most recent finish, or null when ABS's date was unparseable. */
  lastFinishedAt: number | null
  /** The year this finish counts toward. */
  year?: number | null
  /** Whether it is in the Stats numbers. */
  counted?: boolean
  /** False when ABS no longer marks it finished (the book was opened again). */
  stillFinished?: boolean
  /** Shared by rows that look like copies of one book, else null. */
  duplicateGroup?: string | null
}

/** 'counted' is what Stats counts; 'duplicates' looks counted twice;
 *  'uncounted' was set aside, or is no longer marked finished. */
export type HSCompletionView = 'counted' | 'duplicates' | 'uncounted'
export type HSCompletionSort = 'finished' | 'title' | 'author' | 'length'

/** PATCH /hs/completions: one correction. */
export type HSCompletionFixRequest = { mediaItemId: string } & (
  | { action: 'count' | 'uncount' | 'unfinish' | 'refinish' }
  | { action: 'setDate'; finishedAt?: number }
  | { completions: number }
)

/**
 * GET /hs/completions response.
 *
 * `available` is false when the ABS database is not mounted - the completion
 * data has no source on a slim install. Clients must distinguish that from an
 * empty `rows`, which genuinely means "nothing finished yet".
 */
export interface HSCompletionsResponse {
  available: boolean
  /** Rows in this view, across all pages. */
  total: number
  rows: HSCompletion[]
  /** `duplicates` is how many extra copies are being counted. */
  counts?: { counted: number; duplicates: number; uncounted: number }
  /** Counted finishes per year, newest year first. */
  years?: { year: number; count: number }[]
}

/** A raw Goodreads CSV row for matching/import. Only title/author/isbn are used. */
export interface HSGoodreadsRow {
  title: string
  author?: string
  isbn?: string
}

/** POST /hs/finished-books/match body. */
export interface HSFinishedBooksMatchRequest {
  libraryId: string
  rows: HSGoodreadsRow[]
}

export type HSMatchStatus = 'auto' | 'ambiguous' | 'none'

export interface HSMatchCandidate {
  libraryItemId: string
  title: string
  author: string
  score: number
}

/** One input row echoed with its library-match result. */
export interface HSFinishedBookMatch {
  title: string
  author: string | undefined
  isbn: string | undefined
  status: HSMatchStatus
  candidates: HSMatchCandidate[]
}

/** POST /hs/finished-books/match response. */
export interface HSFinishedBooksMatchResponse {
  matches: HSFinishedBookMatch[]
}

/** A reviewed row for import (already resolved to a definite id or a null stub). */
export interface HSFinishedBookImportRow {
  title: string
  libraryItemId?: string | null
  author?: string | null
  isbn?: string | null
  dateFinished?: string | null
  /** The imported star rating, if the source had one. Seeds book_ratings, and
   *  never overwrites a rating the user has since set in the app. */
  rating?: number | null
}

/** POST /hs/finished-books/import body. */
export interface HSFinishedBooksImportRequest {
  rows: HSFinishedBookImportRow[]
  /** When true, also mark matched rows finished in ABS with their backdated
   * dateFinished, so they count toward the stats page. Stub rows (no match) are
   * unaffected - a later promotion job backfills them once their book exists. */
  backfillAbs?: boolean
}

/** POST /hs/finished-books/import response. */
export interface HSUpsertResult {
  inserted: number
  updated: number
  /** How many matched rows were written into ABS as finished (0 unless
   * backfillAbs was set). Absent/0 on servers where the write path is disabled. */
  absBackfilled?: number
}

/** POST /hs/finished-books/sync-abs response. */
export interface HSSyncAbsResult {
  inserted: number
}

/** GET/PUT /hs/finished-books/hardcover response. Never returns the token. */
export interface HSHardcoverAccount {
  connected: boolean
  username: string | null
  lastSyncAt: number | null
  lastSyncStatus: string | null
  lastSyncError: string | null
}

/** PUT /hs/finished-books/hardcover body. */
export interface HSHardcoverConnectRequest {
  token: string
}

export interface HSHardcoverSyncError {
  title: string
  error: string
}

/** POST /hs/finished-books/hardcover/sync response. */
export interface HSHardcoverSyncResult {
  synced: number
  notFound: string[]
  errors: HSHardcoverSyncError[]
}

// --- Integrations (/hs/integrations/config, admin) ------------------------

export type HSAudibleRegion = 'us' | 'ca' | 'uk' | 'au' | 'in' | 'de' | 'es' | 'fr'

/** Which integration fields are pinned by env (read-only in UI). */
export interface HSIntegrationsEnvLocks {
  rmabUrl: boolean
  rmabLoginToken: boolean
  audplexusUrl: boolean
  audplexusKey: boolean
  audibleRegion: boolean
  audibleEnabled: boolean
}

/** GET/PUT /hs/integrations/config response. Never leaks secrets. */
export interface HSIntegrationsConfig {
  rmabUrl: string | null
  rmabConfigured: boolean
  rmabHasToken: boolean
  audplexusUrl: string | null
  audplexusConfigured: boolean
  audplexusHasKey: boolean
  audibleRegion: HSAudibleRegion
  /** Whether the server may call Audible's public catalog API at all. Opt-OUT:
   *  true unless an admin turned it off, so existing installs are unchanged.
   *  When false the /hs/audible/* routes answer as if the catalog were empty and
   *  the nightly series-roster sweep is skipped - so no upcoming books, missing
   *  books, or countdowns, and series progress is owned-only. */
  audibleEnabled: boolean
  validRegions: HSAudibleRegion[]
  env: HSIntegrationsEnvLocks
}

/** PUT /hs/integrations/config body (partial patch; env-pinned fields ignored).
 *  Secret fields: '' ignored (keeps stored), null clears, string sets. */
export interface HSIntegrationsPatch {
  rmabUrl?: string | null // null or '' clears the stored URL
  rmabLoginToken?: string | null
  audplexusUrl?: string | null // null or '' clears the stored URL
  audplexusKey?: string | null
  audibleRegion?: HSAudibleRegion
  audibleEnabled?: boolean
}

// --- Audible catalog search (/hs/audible/*) -------------------------------
// HearthShelf's own mapped shape over Audible's public catalog. Absent optional
// fields are omitted from JSON (undefined), not null.

export interface HSAudibleSearchResult {
  asin: string
  title: string
  author: string
  authorAsin?: string
  narrator?: string
  /** Audible's language name, lowercase ("english", "german"). Absent on
   *  rosters stored before it was recorded. */
  language?: string
  description?: string
  coverArtUrl?: string
  durationMinutes?: number
  /** Release day, "YYYY-MM-DD" (Audible `release_date`). */
  releaseDate?: string
  /** Precise publication instant, ISO 8601 (Audible `publication_datetime`).
   *  Preferred over releaseDate for day-accurate countdowns across time zones. */
  publicationDatetime?: string
  rating?: number
  series?: string
  seriesAsin?: string
  /** True when the release date is in the future (not yet out on Audible).
   *  Computed server-side in mapProduct, so it rides on EVERY Audible result -
   *  search hits, single products, and series children alike. Absent on older
   *  servers, where clients fall back to comparing releaseDate to now. */
  upcoming?: boolean
}

/** GET /hs/audible/search response. */
export interface HSAudibleSearchResponse {
  query: string
  results: HSAudibleSearchResult[]
  totalResults: number
  page: number
  hasMore: boolean
}

/** A series child book: a search result plus its series sequence. `owned` is set
 *  by the server when it has precomputed the roster against the ABS library (a
 *  library-wide fact, ASIN-accurate); absent on older servers, where clients fall
 *  back to matching the roster against owned books locally. */
export interface HSAudibleSeriesBook extends HSAudibleSearchResult {
  sequence: string | null
  owned?: boolean
}

/** GET /hs/audible/series response. Empty (`seriesAsin: null, books: []`) when unresolved. */
export interface HSAudibleSeriesResponse {
  name: string
  seriesAsin: string | null
  seriesTitle?: string
  books: HSAudibleSeriesBook[]
}

// --- Release subscriptions + notifications (/hs/subscriptions, /hs/push) ----
// A user can follow an upcoming book, or a whole series (which tracks every
// future book in it). The nightly series-roster job resolves these against
// Audible + the ABS library and fires push notifications. All the display data
// (title/author/cover/dates) is stored on the subscription so clients - and the
// Home countdown banner - never refetch Audible to render it.

export type HSSubscriptionKind = 'book' | 'series'

/** A user's follow of an upcoming book or a series. `kind` picks which asin is
 *  authoritative: a 'book' sub keys on `asin`; a 'series' sub keys on
 *  `seriesAsin` and auto-covers every future book in that series. */
export interface HSSubscription {
  id: string
  kind: HSSubscriptionKind
  /** Audible product ASIN (book subs) - the specific book being awaited. */
  asin?: string
  /** Audible series ASIN (series subs, and the parent series of a book sub). */
  seriesAsin?: string
  /** The ABS series this follow corresponds to, recorded when the follow was
   *  made from a library or series page. Absent for follows created from an
   *  Audible search, where no ABS series exists yet. Lets the library match a
   *  followed series by id instead of guessing from its name. */
  absSeriesId?: string
  title: string
  author?: string
  seriesTitle?: string
  /** Book's position in its series, when known. */
  sequence?: string | null
  coverArtUrl?: string
  narrator?: string
  durationMinutes?: number
  releaseDate?: string
  publicationDatetime?: string
  /** True once the awaited book has appeared as an owned item in ABS. A series
   *  sub is never "available" itself; its individual future books resolve. */
  available?: boolean
  /** When the awaited book landed in the ABS library (ms epoch), if it has. */
  availableAt?: number | null
  /** Put the book in the user's up-next queue the moment it lands in ABS,
   *  instead of only telling them it arrived. On a series follow this applies
   *  to each future book of the series as it arrives. The release job appends
   *  to the durable hand-queued list, so an Auto rebuild never drops it.
   *  Absent/false = notify only, which is what every follow did before. */
  autoQueue?: boolean
  /** Set once the book has actually been queued, so a re-run of the release job
   *  (or a later re-arrival) can never queue the same book twice - even after
   *  the user has played it and taken it off the queue. */
  autoQueuedAt?: number | null
  createdAt: number
}

/** POST /hs/subscriptions body. Provide the display fields so the server can
 *  store them without a round-trip; it backfills any it can from Audible. */
export interface HSSubscriptionCreate {
  kind: HSSubscriptionKind
  asin?: string
  seriesAsin?: string
  absSeriesId?: string
  title: string
  author?: string
  seriesTitle?: string
  sequence?: string | null
  coverArtUrl?: string
  narrator?: string
  durationMinutes?: number
  releaseDate?: string
  publicationDatetime?: string
  /** Queue the book as soon as it lands, not just notify. See HSSubscription. */
  autoQueue?: boolean
}

/** PATCH /hs/subscriptions/:id body. Only the fields a user can change after the
 *  follow exists; everything else is display data the server owns. */
export interface HSSubscriptionUpdate {
  autoQueue?: boolean
}

/** GET /hs/subscriptions response. */
export interface HSSubscriptionsResponse {
  subscriptions: HSSubscription[]
}

/** Where a notification can be delivered. `inApp` is the shared notification
 *  tray (the bell); `push` is a Mobile push alert; `email` goes to the address on
 *  the user's server account. These are independent - `push` used to be folded
 *  into `inApp`, which left no way to keep the tray but silence the phone. */
export type NotifyChannel = 'inApp' | 'push' | 'email'

/** What a notification can be about. Adding a kind here (plus an entry in
 *  HSNotifyPrefs['types'] and DEFAULT_NOTIFY_PREFS) is the whole cost of a new
 *  notification category - there is no per-key settings-catalog churn. */
export type NotifyType =
  | 'release'
  | 'mention'
  | 'clubInvite'
  | 'reaction'
  | 'reply'
  | 'rating'
  | 'lateNote'
  | 'seriesSuggest'

export interface NotifyChannels {
  inApp: boolean
  push: boolean
  email: boolean
}

export interface NotifyTypePrefs {
  /** Off silences this category on every channel. */
  enabled: boolean
  /** Per-channel overrides. Omitted channels inherit `global`, so a type that
   *  never sets this simply follows the user's global choice. */
  channels?: Partial<NotifyChannels>
}

/** Release alerts carry extra scheduling knobs that no other type needs. */
export interface NotifyReleasePrefs extends NotifyTypePrefs {
  /** Alert when a followed book lands in the ABS library (the "ready to listen"
   *  moment - the core signal). */
  availableInLibrary: boolean
  /** Alert on the book's Audible release date, even before it syncs into ABS. */
  onReleaseDate: boolean
  /** Send a heads-up this many days before release (0 disables the reminder). */
  reminderDaysBefore: number
}

/** Per-user notification preferences: one account-scoped `notifyPrefs` key in
 *  the settings catalog (synced via /hs/settings), consumed by the clients'
 *  settings UI and by the server's delivery paths.
 *
 *  Two layers: `global` is the user's default channel set, and each entry in
 *  `types` may narrow it. Resolve the pair with resolveChannels()/shouldNotify()
 *  in lib/notifications.ts rather than reading the fields directly - that is
 *  where inheritance and the club-invite floor live. */
export interface HSNotifyPrefs {
  global: NotifyChannels
  types: {
    release: NotifyReleasePrefs
    mention: NotifyTypePrefs
    clubInvite: NotifyTypePrefs
    /** Someone reacted to one of your club comments. */
    reaction: NotifyTypePrefs
    /** Someone replied to one of your club comments. A reply you can already
     *  see is the only kind that notifies - see the spoiler note on delivery. */
    reply: NotifyTypePrefs
    /** "How was it?" after you finish a book. In-app only by default: it is a
     *  invitation to reflect, not news, so it should be waiting for you when you
     *  next open the app rather than buzzing the phone the moment a book ends. */
    rating: NotifyTypePrefs
    /** Someone commented at a point you have ALREADY listened past. The normal
     *  note-pop can never fire for these - it only triggers as playback crosses
     *  a timestamp, so a comment posted behind you is silently invisible. This
     *  is the only way you learn about it. Spoiler-safe by construction: you
     *  have already heard that part. */
    lateNote: NotifyTypePrefs
    /** "You seem to like this series - follow it?" after you finish several
     *  books in a series you do not follow. In-app only by default, for the same
     *  reason as `rating`: it is a suggestion, not news. */
    seriesSuggest: NotifyTypePrefs
  }
  /** How many days out a followed book starts showing on the Home countdown
   *  banner. 1-30, default 14. Not a notification, but it has always been
   *  configured alongside these and has no better home. */
  countdownWindowDays: number
}

/** POST /hs/push/register body: an Expo push token for this device. */
export interface HSPushRegister {
  token: string
  platform: 'ios' | 'android'
}

// --- RMAB (/hs/rmab/*) - thin proxy to ReadMeABook -------------------------
// Only the config status is HearthShelf-owned. Every other RMAB body (search
// results, requests, watch lists) is RMAB-defined and forwarded verbatim; it is
// NOT reshaped here. Model those as HSRmabPassthrough unless RMAB's own types are
// shared.

/** GET /hs/rmab/config - the only HS-owned RMAB shape. */
export interface HSRmabConfig {
  configured: boolean
}

/** PATCH /hs/rmab/requests/:id body. Only these two actions are accepted. */
export interface HSRmabRequestPatchBody {
  action: 'cancel' | 'retry'
}

/** RMAB-defined body forwarded verbatim (search results, request objects, watch
 *  lists). Not owned or validated by HearthShelf. */
export type HSRmabPassthrough = unknown

// --- Audplexus (/hs/audplexus/*) - thin proxy, admin -----------------------

/** GET /hs/audplexus/config. Always `{ configured: false }` for non-admins. */
export interface HSAudplexusConfig {
  configured: boolean
}

/** GET /hs/audplexus/status - Audplexus-defined diagnostics body, forwarded verbatim. */
export type HSAudplexusStatus = unknown

// --- Service accounts (/hs/service-accounts, admin) ------------------------

/** An ABS user id tagged as a HearthShelf service account. */
export type HSServiceAccountId = string

/** GET/POST/DELETE /hs/service-accounts response. */
export interface HSServiceAccountsResponse {
  ids: HSServiceAccountId[]
}

// --- Telemetry (/hs/telemetry, admin-editable) -----------------------------

export type HSTelemetryUserBucket = '1' | '2-5' | '6-20' | '21+'
export type HSTelemetryBookBucket = '0' | '1-99' | '100-999' | '1000+'

export interface HSTelemetryPayloadPreview {
  telemetry_id: string
  hs_version: string | null
  abs_version: string | null
  mode: HSMode
  user_bucket: HSTelemetryUserBucket
  book_bucket: HSTelemetryBookBucket
  quests_given: number
  quests_accepted: number
  books_finished: number
  club_books_finished: number
  clubs_active: number
}

/** GET /hs/telemetry response. */
export interface HSTelemetryStatus {
  enabled: boolean
  canEdit: boolean
  payloadPreview: HSTelemetryPayloadPreview
}

// --- Install telemetry (control-plane POST /telemetry/report wire shape) -----
// Shared contract for the anonymous install/heartbeat report that BOTH the
// self-hosted server and the mobile app send to the control plane. Previously
// the server->control-plane payload was an untyped JS literal duplicated by hand
// on each end; this is the single source of truth for that wire shape.
//
// Anonymity is the whole point: the only identity is `telemetry_id`, a random
// per-install handle the client mints itself. No user id, no server id, no
// hostname, no network address. Device model/type are coarse hardware facts
// (millions share a "Pixel 10 Pro") and only ever surface as aggregates on the
// public stats page - a single row never leaves the control-plane database.

/** Which kind of install a report came from. `docker` is the only server value
 *  today; `windows-service` is reserved for the future native server build. */
export type HSInstallPlatform = 'ios' | 'android' | 'docker' | 'windows-service'

/** Coarse device form factor. `server` for headless installs; the rest map from
 *  expo-device's DeviceType on mobile. */
export type HSInstallDeviceType = 'phone' | 'tablet' | 'desktop' | 'server'

/**
 * The install/heartbeat report body. All fields except `telemetry_id` are
 * optional so a client can send only what it knows and older clients keep
 * validating. The control plane clamps/validates every field on ingest.
 *
 * Server installs populate the HS/ABS/quest fields (as before) and set
 * platform='docker', device_type='server'. Mobile installs populate the device
 * fields (model/type/os) + app_version and leave the server-only counters unset.
 */
export interface HSInstallReport {
  /** Random, client-chosen, opaque. `/^[A-Za-z0-9_-]{8,64}$/`. */
  telemetry_id: string
  platform?: HSInstallPlatform
  /** Human device model, e.g. 'Pixel 10 Pro', 'iPhone17,2'. Null/absent on servers. */
  device_model?: string | null
  device_type?: HSInstallDeviceType
  /** OS family, e.g. 'Android', 'iOS'. */
  os_name?: string | null
  os_version?: string | null
  /** The app/build version string. On mobile this is FULL_VERSION (the release
   *  tag, e.g. '0.0.2-R2'); on servers it is hs_version. */
  app_version?: string | null
  // --- server-only usage fields (unchanged from the original telemetry payload) ---
  hs_version?: string | null
  abs_version?: string | null
  mode?: HSMode
  user_bucket?: HSTelemetryUserBucket
  book_bucket?: HSTelemetryBookBucket
  quests_given?: number
  quests_accepted?: number
  books_finished?: number
  club_books_finished?: number
  clubs_active?: number
}

/** One bucket in a public distribution (version, platform, or device model). */
export interface HSInstallDistItem {
  key: string
  count: number
}

/** One day in the installs-over-time series (UTC midnight epoch ms -> active count). */
export interface HSInstallTrendPoint {
  /** UTC-midnight epoch milliseconds for the day bucket. */
  day: number
  count: number
}

/**
 * Aggregate-only public rollup returned by GET /stats/public and rendered by the
 * Website stats dashboard. Never contains a raw install row. Extends the original
 * server-only shape with per-platform counts, device/platform distributions, and
 * the installs-over-time trend that drives the dashboard chart.
 */
export interface HSPublicStats {
  /** Active installs (seen within the active window) across all platforms. */
  active_installs: number
  /** Active installs split by platform, e.g. { ios: 4, android: 6, docker: 12 }. */
  installs_by_platform: Partial<Record<HSInstallPlatform, number>>
  /** app_version distribution across all active installs (all platforms). */
  version_distribution: Record<string, number>
  /** Device-model distribution (mobile installs only; servers have no model). */
  device_model_distribution: Record<string, number>
  /** Daily active-install counts for the trend chart, oldest first. */
  installs_over_time: HSInstallTrendPoint[]
  /** The newest app_version seen among active installs (the "latest version" tile). */
  latest_version: string | null
  /** Lifetime usage counters, summed across active server installs. */
  totals: {
    quests_given: number
    quests_accepted: number
    books_finished: number
    club_books_finished: number
  }
}

// --- Hosted setup / pairing (/hs/hosted/*) --------------------------------
// Host/admin-plane. `connect` is the everyday hosted-SPA login exchange; the rest
// is the pairing wizard + admin recovery. Several forward control-plane JSON
// verbatim - those are CP-owned and typed as named opaque aliases.

/** POST /hs/hosted/connect - exchange a control-plane grant for a per-user ABS token. */
export interface HSHostedConnectRequest {
  grant: string
}

export interface HSHostedConnectResponse {
  token: string
  userId: string
  role: 'user' | 'admin'
}

/**
 * Health of the ABS admin credential the box uses to provision invited users.
 * `valid` = the stored credential authenticates as an admin. `stale` = it's dead
 * but can be re-minted automatically from the service account. `broken` = it's
 * dead and needs an operator reset. `null` = unknown / not applicable.
 */
export type HSAdminCredStatus = 'valid' | 'stale' | 'broken' | null

/** GET /hs/hosted/config status. */
export interface HSHostedConfigStatus {
  mode: HSMode
  paired: boolean
  hasAbsAdminToken: boolean
  issuer: string | null
  /** Health of the stored admin credential (drives the Connect fix UI). */
  adminCredStatus?: HSAdminCredStatus
  /** Whether a stale/broken credential can be recovered automatically. */
  canSelfHeal?: boolean
  /** Whether the login page offers "Sign in with HearthShelf". Absent = yes. */
  loginButtonEnabled?: boolean
}

/** GET /hs/hosted/service-health response. */
export interface HSServiceHealth {
  state: Exclude<HSAdminCredStatus, null> | 'absent'
  paired: boolean
  hasCredential: boolean
  canSelfHeal?: boolean
  hasServicePassword?: boolean
  absUserId?: string | null
  username?: string | null
  isService?: boolean
}

/** POST /hs/hosted/service-credential/override body. */
export interface HSServiceCredentialOverrideRequest {
  /** A known-good admin API key / token to store directly. */
  absAdminToken?: string
  /** A new service-account password to re-sync and re-mint from. */
  servicePassword?: string
}

/** PUT /hs/hosted/config body. */
export interface HSHostedConfigUpdateRequest {
  absAdminToken?: string
  issuer?: string
  jwksUrl?: string
}

export interface HSHostedRecoveredAdmin {
  id: string
  username: string
}

/** POST /hs/hosted/recover-admins response. */
export interface HSHostedRecoverAdminsResponse {
  ok: true
  recovered: HSHostedRecoveredAdmin[]
  count: number
}

/** GET /hs/hosted/email-relay status. */
export interface HSHostedEmailRelayStatus {
  available: boolean
  paired: boolean
  optedOut: boolean
  active: boolean
  host: string
  port: number
}

/** GET /hs/hosted/port-check result. */
export interface HSHostedPortCheckResult {
  open: boolean
  port: number
  publicIp: string | null
}

/** GET /hs/hosted/hsdirect state. */
export interface HSHostedHsDirectState {
  status: 'opted_out' | 'not_paired' | 'pending' | 'active'
  publicUrl: string | null
  host: string | null
}

/** POST /hs/hosted/pair body. */
export interface HSHostedPairRequest {
  controlPlaneUrl?: string
  publicUrl?: string
  name?: string
}

/** POST /hs/hosted/pair response. */
export interface HSHostedPairResponse {
  code: string
  expires_at: string | number
  control_plane: string
  issuer: string
}

/** POST /hs/hosted/invite body. */
export interface HSHostedInviteRequest {
  email: string
  role?: 'admin' | 'user'
}

/** Control-plane-owned response bodies forwarded verbatim by the hosted routes.
 *  Fields are defined by the control plane, not this backend - do not over-specify. */
export type HSHostedReachabilityResult = Record<string, unknown>
export type HSHostedPairStatusResult = Record<string, unknown>
export type HSHostedInviteResult = Record<string, unknown>

// --- Community config (/hs/social/community-config) -----------------------
// Instance-wide community settings + feature kill-switches. `canEdit` reflects
// whether the caller (admin) may PUT changes.

export interface HSCommunityConfig {
  defaultShare: boolean // reading-list leaderboard default (opt-out, on)
  defaultShareListening: boolean // listening-now presence default (off)
  notesEnabled: boolean // public-notes kill-switch (on)
  clubsEnabled: boolean // book-club kill-switch (on)
  canEdit: boolean // caller is admin (may PUT)
}

/** PUT /hs/social/community-config body (partial patch; admin-only). */
export interface HSCommunityConfigPatch {
  defaultShare?: boolean
  defaultShareListening?: boolean
  notesEnabled?: boolean
  clubsEnabled?: boolean
}

/**
 * Where a stored profile photo came from, which is what ranks it.
 *
 * 'upload' is a deliberate choice by the user and always wins: an 'sso' write
 * over an existing 'upload' is a no-op, so syncing a provider photo can never
 * clobber a picture someone picked on purpose.
 *
 * 'sso' means copied from whichever identity provider signed the user in. It
 * was written as the literal string 'clerk' before HearthShelf moved off that
 * provider; readers MUST still accept 'clerk' because the value is persisted in
 * the avatars table on self-hosted servers we do not control and cannot
 * migrate. Writers should only ever emit 'sso'.
 */
export type AvatarSource = 'upload' | 'sso'

/** Normalize a stored avatar source, accepting the legacy 'clerk' spelling. */
export function normalizeAvatarSource(value: unknown): AvatarSource {
  return value === 'sso' || value === 'clerk' ? 'sso' : 'upload'
}
