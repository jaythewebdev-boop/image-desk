export type Kind = 'provenance' | 'generation' | 'privacy' | 'other'

export interface Finding {
  label: string
  kind: Kind
  bytes: number
  details: string[]
}

export interface Options {
  keepIcc: boolean
  keepOrientation: boolean
}

export const defaultOptions: Options = { keepIcc: true, keepOrientation: true }

export interface Result {
  format: 'jpeg' | 'png' | 'webp' | 'unknown'
  findings: Finding[]
  cleaned: Uint8Array | null
  note?: string
}

const latin1 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return s
}
const utf8 = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: false }).decode(b)
const clip = (s: string, n = 400) => {
  const t = s.replace(/\0/g, '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n) + '…' : t
}

const AI_MARKERS = ['trainedAlgorithmicMedia', 'compositeSynthetic', 'compositeWithTrainedAlgorithmicMedia', 'algorithmicMedia']

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

class Collector {
  map = new Map<string, Finding>()
  add(label: string, kind: Kind, bytes: number, details: string[] = []) {
    const f = this.map.get(label)
    if (f) {
      f.bytes += bytes
      for (const d of details) if (!f.details.includes(d) && f.details.length < 40) f.details.push(d)
    } else this.map.set(label, { label, kind, bytes, details: [...details] })
  }
  list() {
    return [...this.map.values()]
  }
}

// ---------- readable strings from binary (C2PA/JUMBF) ----------
function c2paStrings(b: Uint8Array): string[] {
  const runs = latin1(b.subarray(0, 262144)).match(/[\x20-\x7e]{6,}/g) ?? []
  const re = /(claim_generator|issuer|CN=|O=|digitalSourceType|trainedAlgorithmicMedia|c2pa\.[a-z.]+|OpenAI|Adobe|Google|Microsoft|Truepic|Midjourney|Leica|Sony|Nikon|Canon|Firefly|DALL|Stability|Venice)/i
  const out: string[] = []
  for (const r of runs) if (re.test(r) && !out.includes(clip(r, 120))) out.push(clip(r, 120))
  return out.slice(0, 8)
}

// ---------- XMP ----------
function xmpFinding(c: Collector, text: string, bytes: number) {
  const details: string[] = []
  const grab = (name: string, rx: RegExp) => {
    const m = text.match(rx)
    if (m) details.push(`${name}: ${clip(m[1], 160)}`)
  }
  grab('CreatorTool', /CreatorTool(?:>|=")([^<"]+)/)
  grab('DigitalSourceType', /DigitalSourceType(?:>|=")([^<"]+)/)
  grab('Creator', /<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)/)
  grab('Rights', /<dc:rights>[\s\S]*?<rdf:li[^>]*>([^<]+)/)
  if (AI_MARKERS.some((m) => text.includes(m))) c.add('IPTC "Digital Source Type" (AI declaration)', 'provenance', bytes, details)
  else if (text.toLowerCase().includes('c2pa')) c.add('C2PA reference in XMP', 'provenance', bytes, details)
  else c.add('XMP metadata', 'other', bytes, details.length ? details : [clip(text, 160)])
}

// ---------- EXIF ----------
const TAGS: Record<number, string> = {
  0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x0132: 'DateTime',
  0x013b: 'Artist', 0x8298: 'Copyright', 0x9003: 'DateTimeOriginal', 0xa434: 'LensModel', 0x829a: 'ExposureTime',
  0x829d: 'FNumber', 0x8827: 'ISO', 0x920a: 'FocalLength', 0xa430: 'CameraOwnerName', 0xa431: 'BodySerialNumber',
  0xa435: 'LensSerialNumber', 0x9286: 'UserComment',
}
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }

interface ExifInfo {
  ifd0: Set<number>
  orientation: number
  fields: Map<string, string>
  gps: string | null
}

function parseExif(tiff: Uint8Array): ExifInfo {
  const info: ExifInfo = { ifd0: new Set(), orientation: 1, fields: new Map(), gps: null }
  if (tiff.length < 8) return info
  const le = tiff[0] === 0x49
  const dv = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)

  const readVal = (e: number, type: number, count: number): (string | number)[] => {
    const sz = (TYPE_SIZE[type] ?? 1) * count
    let p = e + 8
    if (sz > 4) p = dv.getUint32(e + 8, le)
    if (p < 0 || p + sz > tiff.length) return []
    if (type === 2) return [latin1(tiff.subarray(p, p + count)).replace(/\0.*$/s, '')]
    if (type === 7) return [latin1(tiff.subarray(p, p + count))]
    const out: number[] = []
    for (let i = 0; i < Math.min(count, 8); i++) {
      if (type === 3) out.push(dv.getUint16(p + i * 2, le))
      else if (type === 4) out.push(dv.getUint32(p + i * 4, le))
      else if (type === 5) {
        const d = dv.getUint32(p + i * 8 + 4, le)
        out.push(d ? dv.getUint32(p + i * 8, le) / d : 0)
      }
    }
    return out
  }

  const entries = (off: number) => {
    const list: { tag: number; type: number; count: number; e: number }[] = []
    if (off < 8 || off + 2 > tiff.length) return list
    const n = dv.getUint16(off, le)
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12
      if (e + 12 > tiff.length) break
      list.push({ tag: dv.getUint16(e, le), type: dv.getUint16(e + 2, le), count: dv.getUint32(e + 4, le), e })
    }
    return list
  }

  const walk = (off: number, isIfd0: boolean) => {
    for (const en of entries(off)) {
      if (isIfd0) info.ifd0.add(en.tag)
      if (en.tag === 0x0112) info.orientation = dv.getUint16(en.e + 8, le)
      if (en.tag === 0x8769 && isIfd0) walk(dv.getUint32(en.e + 8, le), false)
      else if (en.tag === 0x8825 && isIfd0) parseGps(dv.getUint32(en.e + 8, le))
      else if (TAGS[en.tag]) {
        let v = readVal(en.e, en.type, en.count)
        if (en.tag === 0x9286 && typeof v[0] === 'string') v = [(v[0] as string).slice(8)]
        const s = v.map((x) => (typeof x === 'number' ? +x.toFixed(4) : x)).join(', ')
        if (s.trim()) info.fields.set(TAGS[en.tag], clip(s, 200))
      }
    }
  }

  const parseGps = (off: number) => {
    const g: Record<number, (string | number)[]> = {}
    for (const en of entries(off)) g[en.tag] = readVal(en.e, en.type, en.count)
    const toDeg = (v?: (string | number)[]) => (v && v.length >= 3 ? Number(v[0]) + Number(v[1]) / 60 + Number(v[2]) / 3600 : NaN)
    const lat = toDeg(g[2]), lon = toDeg(g[4])
    if (!isNaN(lat) && !isNaN(lon)) {
      const la = (g[1]?.[0] === 'S' ? -1 : 1) * lat
      const lo = (g[3]?.[0] === 'W' ? -1 : 1) * lon
      info.gps = `${la.toFixed(5)}, ${lo.toFixed(5)}`
    } else info.gps = 'present'
  }

  walk(dv.getUint32(4, le), true)
  return info
}

/** returns orientation; records findings (skips EXIF that only holds orientation) */
function exifFindings(c: Collector, tiff: Uint8Array, bytes: number): number {
  const x = parseExif(tiff)
  if (x.ifd0.size === 1 && x.ifd0.has(0x0112) && !x.gps && x.fields.size === 0) return x.orientation
  const f = x.fields
  const pick = (keys: string[]) => keys.filter((k) => f.has(k)).map((k) => `${k}: ${f.get(k)}`)
  if (x.gps) c.add('GPS location', 'privacy', 0, [`Coordinates: ${x.gps}`])
  const dev = pick(['Make', 'Model', 'LensModel', 'BodySerialNumber', 'LensSerialNumber', 'CameraOwnerName'])
  if (dev.length) c.add('Camera / device info', 'privacy', 0, dev)
  const who = pick(['Artist', 'Copyright'])
  if (who.length) c.add('Author / copyright', 'privacy', 0, who)
  const sw = pick(['Software'])
  if (sw.length) c.add('Software tag', 'generation', 0, sw)
  const desc = pick(['ImageDescription', 'UserComment'])
  if (desc.length) c.add('Description / comment', 'generation', 0, desc)
  const times = pick(['DateTimeOriginal', 'DateTime'])
  if (times.length) c.add('Timestamps', 'privacy', 0, times)
  c.add('EXIF block', 'other', bytes, pick(['ExposureTime', 'FNumber', 'ISO', 'FocalLength']))
  return x.orientation
}

function orientationSegment(o: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ])
}

// A minimal TIFF profile retains only the display orientation.
function orientationTiff(o: number): Uint8Array {
  return new Uint8Array([
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1,
    1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0,
  ])
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}
const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0))
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, data.length)
  out.set(ascii(type), 4)
  out.set(data, 8)
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}
function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length + (data.length & 1))
  out.set(ascii(type))
  new DataView(out.buffer).setUint32(4, data.length, true)
  out.set(data, 8)
  return out
}
function cleanJpeg(b: Uint8Array, opt: Options): Result {
  const c = new Collector()
  const parts: Uint8Array[] = [b.subarray(0, 2)]
  let i = 2, orientation = 1, ended = false
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('Invalid JPEG marker')
    const start = i
    while (i < b.length && b[i] === 0xff) i++
    if (i >= b.length) throw new Error('Truncated JPEG')
    const marker = b[i++]
    if (marker === 0xd9) {
      parts.push(b.subarray(start, i))
      if (i < b.length) c.add('Trailing data', 'other', b.length - i)
      ended = true
      break
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(b.subarray(start, i))
      continue
    }
    if (i + 2 > b.length) throw new Error('Truncated JPEG segment')
    const len = (b[i] << 8) | b[i + 1]
    const end = i + len
    if (len < 2 || end > b.length) throw new Error('Invalid JPEG segment length')
    const seg = b.subarray(start, end)
    const data = b.subarray(i + 2, end)
    const head = latin1(data.subarray(0, 32))
    let keep = true
    if (marker >= 0xe0 && marker <= 0xef) {
      keep = false
      if (marker === 0xe0 && head.startsWith('JFIF\0') && data.length >= 14) {
        const jfif = new Uint8Array(18)
        jfif.set([0xff, 0xe0, 0, 16])
        jfif.set(data.subarray(0, 14), 4)
        jfif[16] = 0; jfif[17] = 0
        parts.push(jfif)
        if (data.length > 14) c.add('JFIF thumbnail', 'privacy', data.length - 14)
      } else if (marker === 0xe1 && head.startsWith('Exif\0\0')) {
        orientation = exifFindings(c, data.subarray(6), seg.length)
      } else if (marker === 0xe1 && head.includes('ns.adobe.com')) {
        xmpFinding(c, utf8(data), seg.length)
      } else if (marker === 0xe2 && head.startsWith('ICC_PROFILE')) {
        keep = opt.keepIcc
        if (!keep) c.add('ICC colour profile', 'other', seg.length)
      } else if (marker === 0xeb && /jp|c2pa|jumb/.test(head)) {
        c.add('C2PA / JUMBF data', 'provenance', seg.length, c2paStrings(data))
      } else if (marker === 0xed) c.add('IPTC / Photoshop resources', 'other', seg.length)
      else if (marker === 0xee && head.startsWith('Adobe')) keep = true
      else c.add('JPEG application data', 'other', seg.length)
    } else if (marker === 0xfe) {
      keep = false
      c.add('JPEG comment', 'generation', seg.length, [clip(utf8(data), 200)])
    }
    if (keep) parts.push(seg)
    i = end
    if (marker === 0xda) {
      // Preserve entropy-coded scan data, including escaped FF and restart markers.
      const scanStart = i
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue }
        const markerStart = i
        while (i < b.length && b[i] === 0xff) i++
        if (i >= b.length) throw new Error('Truncated JPEG scan')
        if (b[i] === 0 || (b[i] >= 0xd0 && b[i] <= 0xd7)) { i++; continue }
        i = markerStart
        break
      }
      parts.push(b.subarray(scanStart, i))
    }
  }
  if (!ended) throw new Error('Missing JPEG end marker')
  if (opt.keepOrientation && orientation > 1 && orientation <= 8) {
    const at = parts[1]?.[1] === 0xe0 ? 2 : 1
    parts.splice(at, 0, orientationSegment(orientation))
  }
  return { format: 'jpeg', findings: c.list(), cleaned: concat(parts) }
}

// ---------- PNG ----------
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'pHYs', 'bKGD', 'hIST', 'sPLT', 'acTL', 'fcTL', 'fdAT', 'cICP', 'mDCV', 'cLLI'])
const GEN_KEYS = ['parameters', 'prompt', 'workflow', 'software', 'comment', 'description', 'source', 'title', 'author', 'model', 'negative_prompt', 'seed']
function cleanPng(b: Uint8Array, opt: Options): Result {
  const c = new Collector()
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const parts: Uint8Array[] = [b.subarray(0, 8)]
  let i = 8, ended = false
  while (i + 12 <= b.length) {
    const len = dv.getUint32(i)
    const type = latin1(b.subarray(i + 4, i + 8))
    const end = i + 12 + len
    if (end > b.length) throw new Error('Truncated PNG chunk')
    const chunk = b.subarray(i, end)
    const data = b.subarray(i + 8, i + 8 + len)
    if (PNG_KEEP.has(type)) parts.push(chunk)
    else if (type === 'iCCP') {
      if (opt.keepIcc) parts.push(chunk)
      else c.add('ICC colour profile', 'other', chunk.length)
    } else if (type === 'caBX' || type === 'caMs') c.add('C2PA Content Credentials', 'provenance', chunk.length, c2paStrings(data))
    else if (type === 'eXIf') {
      const o = exifFindings(c, data, chunk.length)
      if (opt.keepOrientation && o > 1 && o <= 8) parts.push(pngChunk('eXIf', orientationTiff(o)))
    } else if (['tEXt', 'iTXt', 'zTXt'].includes(type)) {
      const z = data.indexOf(0)
      const key = latin1(data.subarray(0, z < 0 ? data.length : z))
      const value = type === 'tEXt' && z >= 0 ? latin1(data.subarray(z + 1)) : ''
      if (key === 'XML:com.adobe.xmp' && value) xmpFinding(c, value, chunk.length)
      else c.add('Text: ' + clip(key, 60), GEN_KEYS.includes(key.toLowerCase()) ? 'generation' : 'other', chunk.length, value ? [clip(value, 200)] : [])
    } else {
      if (/^[A-Z]/.test(type)) throw new Error('Unsupported critical PNG chunk')
      c.add('PNG ' + type, 'other', chunk.length)
    }
    i = end
    if (type === 'IEND') { ended = true; break }
  }
  if (!ended) throw new Error('Missing PNG end chunk')
  if (i < b.length) c.add('Trailing data', 'other', b.length - i)
  return { format: 'png', findings: c.list(), cleaned: concat(parts) }
}

// ---------- WebP ----------
function cleanWebp(b: Uint8Array, opt: Options): Result {
  const c = new Collector()
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const limit = dv.getUint32(4, true) + 8
  if (limit > b.length || limit < 12) throw new Error('Invalid WebP length')
  const parts: Uint8Array[] = []
  let i = 12, orientation = 1, vp8x: Uint8Array | null = null
  while (i + 8 <= limit) {
    const type = latin1(b.subarray(i, i + 4))
    const size = dv.getUint32(i + 4, true)
    const end = i + 8 + size + (size & 1)
    if (end > limit) throw new Error('Truncated WebP chunk')
    const chunk = b.subarray(i, end)
    const data = b.subarray(i + 8, i + 8 + size)
    if (type === 'EXIF') {
      orientation = exifFindings(c, latin1(data.subarray(0, 6)).startsWith('Exif') ? data.subarray(6) : data, chunk.length)
    } else if (type === 'XMP ') xmpFinding(c, utf8(data), chunk.length)
    else if (type === 'C2PA') c.add('C2PA Content Credentials', 'provenance', chunk.length, c2paStrings(data))
    else if (type === 'ICCP' && !opt.keepIcc) c.add('ICC colour profile', 'other', chunk.length)
    else if (type === 'VP8X') {
      if (size < 10) throw new Error('Invalid WebP extended header')
      vp8x = chunk.slice()
      vp8x[8] &= ~(0x08 | 0x04 | (opt.keepIcc ? 0 : 0x20))
      parts.push(vp8x)
    } else if (['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(type)) parts.push(chunk)
    else c.add('WebP ' + type, 'other', chunk.length)
    i = end
  }
  if (i !== limit) throw new Error('Invalid WebP chunk boundary')
  if (opt.keepOrientation && orientation > 1 && orientation <= 8 && vp8x) {
    vp8x[8] |= 0x08
    parts.push(riffChunk('EXIF', orientationTiff(orientation)))
  }
  if (limit < b.length) c.add('Trailing data', 'other', b.length - limit)
  const body = concat(parts)
  const header = new Uint8Array(12)
  header.set(ascii('RIFF'), 0); header.set(ascii('WEBP'), 8)
  new DataView(header.buffer).setUint32(4, body.length + 4, true)
  return { format: 'webp', findings: c.list(), cleaned: concat([header, body]) }
}

export function analyze(b: Uint8Array, opt: Options = defaultOptions): Result {
  try {
    if (b[0] === 0xff && b[1] === 0xd8) return cleanJpeg(b, opt)
    if (b.length >= 8 && b[0] === 0x89 && latin1(b.subarray(1, 4)) === 'PNG') return cleanPng(b, opt)
    if (latin1(b.subarray(0, 4)) === 'RIFF' && latin1(b.subarray(8, 12)) === 'WEBP') return cleanWebp(b, opt)
  } catch {
    return { format: 'unknown', findings: [], cleaned: null, note: 'This image could not be parsed safely.' }
  }
  return { format: 'unknown', findings: [], cleaned: null, note: 'Unsupported format. Use JPEG, PNG or WebP.' }
}
