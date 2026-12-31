import { openPapers } from './source.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createCanvas } from './pdf.mjs'
const { loadImage } = createRequire(import.meta.url)('@napi-rs/canvas')

// A missing image decoder leaves the page white, or nearly so, without an error. Printed scans have far more ink.
async function ink(png) {
  const image = await loadImage(png)
  const ctx = createCanvas(image.width, image.height).getContext('2d')
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, image.width, image.height)
  let dark = 0
  for (let i = 0; i < data.length; i += 4) if (data[i] + data[i+1] + data[i+2] < 480) dark++
  return dark / (data.length / 4)
}
const MIN_INK = 0.005
const bank = await openPapers(process.argv[2])
try {
  console.log(bank.status)
  const ten = bank.plan(0)
  assert.equal(new Set(ten).size, 10)
  const count = process.argv.includes('--all') ? bank.status.graded : ten.length
  const seen = new Set()
  for (let i = 0; i < count; i++) {
    const item = bank.describe(i)
    assert.equal(item.year, 2025)
    assert.equal(item.series, 'A')
    assert.equal(item.stage, 'Prelims')
    assert(!seen.has(item.number))
    seen.add(item.number)
    assert(!('answer' in item))
    assert.equal(['A','B','C','D'].filter(c => bank.grade(i,c).correct).length, 1)
    const png = await bank.render(i)
    assert(png.length > 1000 && png.subarray(1,4).toString() === 'PNG')
    assert(await ink(png) > MIN_INK, 'A scan rendered blank')
  }
  // One reference page from each source, year and stage: the scans use different image formats.
  const samples = new Map()
  for (const r of bank.references()) {
    const name = `${r.source}/${r.year}/${r.stage}`
    // Not the cover, and not the empty rough-work pages at the end.
    if (!samples.has(name) && !(r.originalPage < 3)) samples.set(name, r)
  }
  for (const [name, r] of samples) assert(await ink(await bank.renderReference(r.index)) > MIN_INK, `Reference ${name} rendered blank`)
  console.log('Passed. Rendered and checked',count,'distinct quiz items and',samples.size,'sample reference pages. None are blank. No progress saved.')
} finally { await bank.close() }
