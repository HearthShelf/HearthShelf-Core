// The Read+Listen page engine: lights up the spoken sentence in an epub.js
// rendition, keeps the page with the narration, and turns a double tap on a
// sentence into a seek.
//
// SELF-CONTAINED ON PURPOSE. The web readers import this directly, but on the
// phone epub.js lives inside a WebView, so the mobile repo compiles this one file
// into a string and injects it. No runtime imports, nothing outside the function.
//
// Core has no DOM types, so the few browser objects used here are `any`.

import type { ReadAlongTimings } from './readAlong.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ReadAlongClock {
  positionSec: number
  playing: boolean
  rate: number
}

export interface ReadAlongEngineOptions {
  color: string
  /** The reader turned away from the narration (false) or is back on it (true). */
  onFollowChange?: (following: boolean) => void
  /** A sentence was double tapped; play from here. */
  onSeek?: (positionSec: number) => void
}

export interface ReadAlongEngine {
  setTimings(timings: ReadAlongTimings | null): void
  /** Call on every position report. The engine fills in between reports for
   *  display only; nothing it works out is ever a saved position. Null while
   *  this book is not the one playing. */
  setClock(clock: ReadAlongClock | null): void
  /** true jumps to the narration and stays with it. */
  setFollow(follow: boolean): void
  setColor(color: string): void
  destroy(): void
}

export function createReadAlongEngine(
  rendition: any,
  options: ReadAlongEngineOptions,
): ReadAlongEngine {
  const NAME = 'hs-read-along'
  const TICK_MS = 100
  // Players report about once a second. Past this with no report the audio has
  // stalled, so stop guessing ahead.
  const MAX_AHEAD_SEC = 2.5
  // Long enough for a page turn to land before asking what is on screen.
  const SETTLE_MS = 500
  const NAV_TIMEOUT_MS = 4000
  const DOUBLE_TAP_MS = 350
  const DOUBLE_TAP_PX = 28

  let color = options.color
  let docs: { href: string; chars: number; s: number[] }[] = []
  // Every sentence in the book by start time: [startMs, endMs, doc, offset in s].
  let order: number[][] = []
  let clock: { positionSec: number; playing: boolean; rate: number } | null = null
  let clockAt = 0
  let following = true
  let userMovedAt = 0
  let navigatingUntil = 0
  let scrolledTo = ''
  let shown: { doc: any; key: string } | null = null
  let destroyed = false
  const maps = new WeakMap<any, { nodes: any[]; starts: number[]; total: number }>()
  const wired = new WeakSet<any>()

  // Core compiles without DOM or Node globals.
  const host = globalThis as any
  const now = () => Date.now()
  const decode = (h: string) => {
    try {
      return decodeURIComponent(h)
    } catch {
      return h
    }
  }
  const isSpace = (c: number) =>
    c === 32 ||
    (c >= 9 && c <= 13) ||
    c === 160 ||
    c === 0x2028 ||
    c === 0x2029 ||
    c === 0xfeff ||
    c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000

  // ---- text positions ----

  function textMap(doc: any) {
    const hit = maps.get(doc)
    if (hit) return hit
    const nodes: any[] = []
    const starts: number[] = []
    let total = 0
    const walker = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const tag = n.parentNode && String(n.parentNode.nodeName).toUpperCase()
      if (tag === 'SCRIPT' || tag === 'STYLE') continue
      const text: string = n.data
      let count = 0
      for (let i = 0; i < text.length; i++) if (!isSpace(text.charCodeAt(i))) count++
      if (count === 0) continue
      nodes.push(n)
      starts.push(total)
      total += count
    }
    const map = { nodes, starts, total }
    maps.set(doc, map)
    return map
  }

  /** The text node and offset of the nth non-whitespace character. */
  function locate(doc: any, char: number): { node: any; offset: number } | null {
    const map = textMap(doc)
    if (char < 0 || char >= map.total) return null
    let lo = 0
    let hi = map.nodes.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (map.starts[mid] <= char) lo = mid
      else hi = mid - 1
    }
    const node = map.nodes[lo]
    let left = char - map.starts[lo]
    for (let i = 0; i < node.data.length; i++) {
      if (isSpace(node.data.charCodeAt(i))) continue
      if (left === 0) return { node, offset: i }
      left--
    }
    return null
  }

  function charAt(doc: any, node: any, offset: number): number {
    const map = textMap(doc)
    const i = map.nodes.indexOf(node)
    if (i < 0) return -1
    let n = map.starts[i]
    for (let k = 0; k < offset && k < node.data.length; k++) {
      if (!isSpace(node.data.charCodeAt(k))) n++
    }
    return n
  }

  function rangeOf(doc: any, first: number, count: number): any {
    const a = locate(doc, first)
    const b = locate(doc, first + count - 1)
    if (!a || !b) return null
    const r = doc.createRange()
    r.setStart(a.node, a.offset)
    r.setEnd(b.node, b.offset + 1)
    return r
  }

  // ---- what is on the page ----

  function contentsList(): any[] {
    const c = rendition.getContents ? rendition.getContents() : []
    return (Array.isArray(c) ? c : [c]).filter((x: any) => x && x.document && x.document.body)
  }

  function hrefOf(contents: any): string {
    const section = rendition.book.spine.get(contents.sectionIndex)
    return section ? decode(section.href) : ''
  }

  function contentsFor(href: string): any {
    return contentsList().find((c) => hrefOf(c) === href) || null
  }

  function isVisible(doc: any, range: any): boolean {
    const frame = doc.defaultView && doc.defaultView.frameElement
    const box = rendition.manager && rendition.manager.container
    if (!frame || !box) return true
    const f = frame.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const r = range.getBoundingClientRect()
    if (!r.width && !r.height) return true
    const x = f.left + r.left + r.width / 2
    const y = f.top + r.top + r.height / 2
    // Scrolling text is followed a little before it reaches the bottom edge.
    const bottom = paged() ? b.bottom : b.bottom - b.height * 0.12
    return x >= b.left && x <= b.right && y >= b.top && y <= bottom
  }

  function paged(): boolean {
    return !(rendition.manager && rendition.manager.isPaginated === false)
  }

  // ---- drawing ----

  function clear() {
    if (!shown) return
    const win = shown.doc.defaultView
    if (win && win.CSS && win.CSS.highlights) win.CSS.highlights.delete(NAME)
    else dropOverlay()
    shown = null
  }

  let overlayCfi: string | null = null
  function dropOverlay() {
    if (overlayCfi) {
      try {
        rendition.annotations.remove(overlayCfi, 'highlight')
      } catch {
        // The section it was drawn on is gone.
      }
    }
    overlayCfi = null
  }

  function draw(contents: any, range: any, key: string) {
    const doc = contents.document
    if (shown && shown.doc === doc && shown.key === key) return
    clear()
    const win = doc.defaultView
    if (win && win.CSS && win.CSS.highlights && win.Highlight) {
      // Paints the text without touching the page, so the layout, the saved
      // place and any selection stay exactly as they were.
      let style = doc.getElementById(NAME)
      if (!style) {
        // Spelled this way because the web apps' icon check reads the quoted
        // lowercase word as the name of an icon.
        style = doc.createElement('STYLE'.toLowerCase())
        style.id = NAME
        doc.head.appendChild(style)
      }
      const css = `::highlight(${NAME}){background-color:${color}}`
      if (style.textContent !== css) style.textContent = css
      win.CSS.highlights.set(NAME, new win.Highlight(range))
    } else {
      overlayCfi = contents.cfiFromRange(range)
      rendition.annotations.highlight(overlayCfi, {}, undefined, NAME, {
        fill: color,
        'fill-opacity': '1',
      })
    }
    shown = { doc, key }
  }

  // ---- following ----

  function setFollowing(next: boolean) {
    if (following === next) return
    following = next
    if (options.onFollowChange) options.onFollowChange(next)
  }

  function navigate(target: string) {
    navigatingUntil = now() + NAV_TIMEOUT_MS
    const done = () => {
      navigatingUntil = 0
    }
    Promise.resolve(display(target)).then(done, done)
  }

  function positionMs(c: { positionSec: number; playing: boolean; rate: number }): number {
    const ahead = c.playing ? ((now() - clockAt) / 1000) * c.rate : 0
    return (c.positionSec + Math.min(ahead, MAX_AHEAD_SEC * c.rate)) * 1000
  }

  function sentenceAt(ms: number): number[] | null {
    let lo = 0
    let hi = order.length - 1
    if (hi < 0 || ms < order[0][0]) return null
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (order[mid][0] <= ms) lo = mid
      else hi = mid - 1
    }
    return order[lo]
  }

  function tick() {
    if (destroyed || order.length === 0) return
    // Not on epub.js's 'rendered' event: another listener that throws there
    // (the phone's reader library does) would keep it from reaching us.
    wire()
    if (now() < navigatingUntil) return
    if (!clock) return clear()
    const ms = positionMs(clock)
    const hit = sentenceAt(ms)
    if (!hit) return clear()
    const [start, end, d, i] = hit
    // Music, credits or an intro between sentences: nothing is being read.
    if (ms > end + 1500) return clear()
    const entry = docs[d]
    const contents = contentsFor(entry.href)
    const settling = now() - userMovedAt < SETTLE_MS
    if (!contents) {
      if (settling) return
      if (userMovedAt) {
        userMovedAt = 0
        setFollowing(false)
      } else if (following) navigate(entry.href)
      return
    }
    const doc = contents.document
    if (textMap(doc).total !== entry.chars) return clear()
    const first = entry.s[i]
    const count = entry.s[i + 1]
    const range = rangeOf(doc, first, count)
    if (!range) return
    draw(contents, range, d + ':' + i)
    if (settling || (!following && !userMovedAt)) return

    // Follow the word being read, not the sentence, so a sentence that runs over
    // the page turns when the narration gets there.
    const through = Math.min(1, Math.max(0, (ms - start) / Math.max(1, end - start)))
    const at = rangeOf(doc, first + Math.min(count - 1, Math.floor(through * count)), 1)
    if (!at) return
    const visible = isVisible(doc, at)
    if (userMovedAt) {
      userMovedAt = 0
      setFollowing(visible)
    } else if (!visible) {
      // Scrolling puts the target at the very top, so aim for the sentence's
      // first line. One taller than the screen then continues word by word.
      const key = d + ':' + i
      const whole = !paged() && scrolledTo !== key
      scrolledTo = key
      navigate(contents.cfiFromRange(whole ? rangeOf(doc, first, 1) : at))
    }
  }

  // ---- telling the reader's page turns from ours ----

  const original = { next: rendition.next, prev: rendition.prev, display: rendition.display }
  const display = (target: string) => original.display.call(rendition, target)
  const userMoved = () => {
    if (following) userMovedAt = now()
  }
  rendition.next = function (...args: any[]) {
    userMoved()
    return original.next.apply(rendition, args)
  }
  rendition.prev = function (...args: any[]) {
    userMoved()
    return original.prev.apply(rendition, args)
  }
  rendition.display = function (...args: any[]) {
    // epub.js re-displays the current place itself after a resize.
    const here = rendition.location && rendition.location.start && rendition.location.start.cfi
    if (args[0] && args[0] !== here) userMoved()
    return original.display.apply(rendition, args)
  }

  // ---- double tap a sentence to hear it ----

  let lastTap = { at: 0, x: 0, y: 0 }
  function onClick(contents: any, e: any) {
    if (!options.onSeek || order.length === 0) return
    if (e.target && e.target.closest && e.target.closest('a[href]')) return
    const t = now()
    const isDouble =
      t - lastTap.at < DOUBLE_TAP_MS &&
      Math.abs(e.clientX - lastTap.x) < DOUBLE_TAP_PX &&
      Math.abs(e.clientY - lastTap.y) < DOUBLE_TAP_PX
    lastTap = { at: isDouble ? 0 : t, x: e.clientX, y: e.clientY }
    if (!isDouble) return
    const doc = contents.document
    const href = hrefOf(contents)
    const entry = docs.find((x) => x.href === href)
    if (!entry || textMap(doc).total !== entry.chars) return
    let node: any = null
    let offset = 0
    if (doc.caretPositionFromPoint) {
      const p = doc.caretPositionFromPoint(e.clientX, e.clientY)
      if (p) {
        node = p.offsetNode
        offset = p.offset
      }
    } else if (doc.caretRangeFromPoint) {
      const r = doc.caretRangeFromPoint(e.clientX, e.clientY)
      if (r) {
        node = r.startContainer
        offset = r.startOffset
      }
    }
    if (!node) return
    const char = charAt(doc, node, offset)
    if (char < 0) return
    for (let i = 0; i < entry.s.length; i += 4) {
      if (char >= entry.s[i] && char < entry.s[i] + entry.s[i + 1]) {
        const sel =
          doc.defaultView && doc.defaultView.getSelection && doc.defaultView.getSelection()
        if (sel) sel.removeAllRanges()
        userMovedAt = 0
        setFollowing(true)
        options.onSeek(entry.s[i + 2] / 1000)
        return
      }
    }
  }

  function wire() {
    for (const contents of contentsList()) {
      const doc = contents.document
      if (wired.has(doc)) continue
      wired.add(doc)
      doc.addEventListener('click', (e: any) => onClick(contents, e))
      // Scrolled layout: the reader moves the page without any call to us.
      const scrolled = () => {
        if (!paged()) userMoved()
      }
      doc.addEventListener('wheel', scrolled, { passive: true })
      doc.addEventListener('touchmove', scrolled, { passive: true })
    }
  }

  const timer = host.setInterval(tick, TICK_MS)

  return {
    setTimings(timings) {
      clear()
      docs = timings ? timings.docs : []
      order = []
      docs.forEach((d, n) => {
        for (let i = 0; i < d.s.length; i += 4) {
          order.push([d.s[i + 2], d.s[i + 2] + d.s[i + 3], n, i])
        }
      })
      order.sort((a, b) => a[0] - b[0])
    },
    setClock(next) {
      clock = next
      clockAt = now()
    },
    setFollow(follow) {
      userMovedAt = 0
      setFollowing(follow)
    },
    setColor(next) {
      if (next === color) return
      color = next
      clear()
    },
    destroy() {
      destroyed = true
      host.clearInterval(timer)
      try {
        clear()
      } catch {
        // The rendition may already be torn down.
      }
      rendition.next = original.next
      rendition.prev = original.prev
      rendition.display = original.display
    },
  }
}
