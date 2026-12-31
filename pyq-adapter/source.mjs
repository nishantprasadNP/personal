// Node only. Keep the index and answer key out of the Vite client.
import { createRequire } from 'node:module'
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDocument, renderParts } from './pdf.mjs'
const require = createRequire(import.meta.url)
const files = require('./sources.json')
const geo = require('./geography.json')
const pages = require('./pages.json')
const quiz = require('./quiz.json')
// [clip, year, stage, paper, number, topic]: clips matched to one exact paper by printed number, wording and page order.
const links = require('./geography-links.json')
const officialKey = 'https://www.upsc.gov.in/uploads/2026/05/AnsKeyCivilServicesP-Exam-2025-GeneralStudies-I-130526-1.pdf'
const subjects = ['Geography', 'Polity', 'Economics', 'History', 'Environment']

export const defaultFolder = process.env.PYQ_DIR || join(homedir(), 'UPSC-Materials', 'PYQs')

export async function identify(folder = defaultFolder) {
  const found = {}
  let ignored = 0
  const root = resolve(folder)
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.pdf$/i.test(entry.name)) continue
    const path = join(root, entry.name)
    const size = (await stat(path)).size
    const kind = Object.keys(files).find(k => files[k].bytes === size)
    if (!kind || found[kind]) { ignored++; continue }
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(path)) hash.update(chunk)
    if (hash.digest('hex') === files[kind].sha256) found[kind] = path
    else ignored++
  }
  if (!found.geo && !found.pages) throw new Error('No matching original PDF. Use the unchanged Geography or Topicwise PDF in your local PYQ folder.')
  return { found, ignored }
}

function makeReferences(found) {
  const rows = []
  if (found.geo) {
    for (const [page, box, number] of geo) {
      rows.push({ source: 'geo', page, box, stage: page <= 32 ? 'Prelims' : 'Mains',
        year: number ? 2025 : null, number, hints: [['Geography', null]] })
    }
  }
  if (found.pages) {
    for (const [year, stage, paper, originalPage, page, hints] of pages) {
      rows.push({ source: 'pages', page, originalPage, paper, year, stage, hints, box: [15, 91, 580, 813] })
    }
  }
  return rows
}

// Prefer the pre-cut clip when it was matched by hand to this exact paper.
// A printed question number alone must never be used to match another year or set.
function makePool(found) {
  const clips = new Map(geo.filter(r => r[2]).map(([page, box, n]) => [n, [page, box]]))
  const all = quiz.filter(q => found.pages || (found.geo && clips.has(q.number)))
  const grouped = subjects.map(s => all.filter(q => q.subject === s))
  const pool = []
  for (let i = 0; i < Math.max(...grouped.map(group => group.length)); i++) {
    for (const group of grouped) {
      const q = group[i]
      if (!q) continue
      const clip = found.geo && clips.get(q.number)
      const parts = clip ? [clip] : q.parts
      const source = clip ? 'geo' : 'pages'
      const originalPage = pages.find(r => r[4] === q.parts[0][0])?.[3]
      const meta = { year: 2025, stage: 'Prelims', paper: 'GS I', series: 'A',
        number: q.number, subject: q.subject, source, page: parts[0][0], originalPage }
      pool.push({ q, source, parts, meta })
    }
  }
  return pool
}

// One job per open PDF. Only decode the requested page and release it after rendering.
function renderer(found) {
  const jobs = new Map()
  let queue = Promise.resolve()
  let closed = false
  async function open(kind) {
    if (!jobs.has(kind)) jobs.set(kind, openDocument(found[kind]))
    const doc = await (await jobs.get(kind)).promise
    if (doc.numPages !== files[kind].length) throw new Error('Source PDF has changed. Restart the importer.')
    return doc
  }
  const draw = async (kind, parts, scale) => renderParts(await open(kind), parts, scale)
  return {
    open,
    render(kind, parts, scale) {
      if (closed) throw new Error('PDF reader closed')
      const work = queue.then(() => draw(kind, parts, scale))
      queue = work.then(() => {}, () => {})
      return work
    },
    async close() {
      closed = true
      await queue
      for (const job of jobs.values()) await (await job).destroy()
      jobs.clear()
    }
  }
}

function at(list, index) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= list.length) throw new RangeError('Invalid source index')
  return list[index]
}

export function nextTen(totalShown, size) {
  if (!Number.isSafeInteger(totalShown) || totalShown < 0 || !Number.isSafeInteger(size) || size < 10)
    throw new RangeError('Need a nonnegative shown total and at least 10 distinct questions.')
  return Array.from({ length: 10 }, (_, i) => (totalShown % size + i) % size)
}

export async function openPapers(folder = defaultFolder) {
  const { found, ignored } = await identify(folder)
  const pool = makePool(found)
  const refs = makeReferences(found)
  const reader = renderer(found)
  const coverage = Object.fromEntries(subjects.map(s => [s, pool.filter(row => row.q.subject === s).length]))
  return {
    status: Object.freeze({ geography: !!found.geo, topicwise: !!found.pages, ignored,
      graded: pool.length, referenceClips: found.geo ? geo.length : 0,
      referencePages: found.pages ? pages.length : 0, coverage, poolVersion: found.pages ? '2025-a-v1' : '2025-a-geo-v1' }),
    plan(totalShown) { return nextTen(totalShown, pool.length) },
    describe(index) { return { ...at(pool, index).meta } },
    render(index) {
      const row = at(pool, index)
      return reader.render(row.source, row.parts, 3)
    },
    grade(index, choice) {
      if (!['A','B','C','D'].includes(choice)) throw new RangeError('Select A, B, C or D')
      const { q } = at(pool, index)
      return { correct: choice === q.answer, answer: q.answer, topic: q.topic, focus: q.focus,
        key: officialKey, keyPage: 1, number: q.number }
    },
    references() {
      return refs.map(({box, ...meta}, index) => ({ index, ...structuredClone(meta) }))
    },
    renderReference(index) {
      const { source, page, box } = at(refs, index)
      return reader.render(source, [[page, box]], source === 'geo' && page <= 32 ? 3 : 2)
    },
    // Geography clips with a proven year and number. Subject comes from the Geography PDF itself.
    geographyQuestions() {
      return found.geo ? links.map(([clip, year, stage, paper, number, topic]) =>
        ({ clip, year, stage, paper, number, topic, parts: [[geo[clip][0], [...geo[clip][1]]]] })) : []
    },
    // For the local OCR reader. Server only: never pass these to a client.
    document(source) { return found[source] ? reader.open(source) : null },
    renderParts(source, parts, scale = 3) { return reader.render(source, parts, scale) },
    close: reader.close
  }
}
