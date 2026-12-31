// Node only. The one place that loads PDF.js and the canvas, so both always match.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const require = createRequire(import.meta.url)

export const loadPdfjs = () => import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href)
export const createCanvas = (width, height) => require('@napi-rs/canvas').createCanvas(width, height)

// Local decoder and font files shipped with PDF.js. Without the wasm folder, some scans render blank.
const asset = name => join(dirname(require.resolve('pdfjs-dist/package.json')), name) + '/'

export async function openDocument(file) {
  const pdf = await loadPdfjs()
  return pdf.getDocument({
    url: pathToFileURL(file).href, isEvalSupported: false, useSystemFonts: false,
    disableFontFace: true, verbosity: 0,
    wasmUrl: asset('wasm'), standardFontDataUrl: asset('standard_fonts'), cMapUrl: asset('cmaps'), cMapPacked: true
  })
}

// parts: [pageNumber, [left, top, right, bottom], turn?] in PDF points from the top left, joined top to bottom.
// turn is 90, 180 or 270 degrees clockwise for pages scanned sideways or upside down. The box is measured after turning.
export async function renderParts(doc, parts, scale) {
  const width = Math.max(...parts.map(([, b]) => Math.ceil((b[2]-b[0]) * scale)))
  const heights = parts.map(([, b]) => Math.ceil((b[3]-b[1]) * scale))
  const gap = 12
  const height = heights.reduce((x, y) => x + y, 0) + (parts.length-1)*gap
  const output = createCanvas(width, height)
  const ctx = output.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  let y = 0
  for (const [index, [pageNo, [left, top], turn = 0]] of parts.entries()) {
    const page = await doc.getPage(pageNo)
    try {
      const fragment = createCanvas(width, heights[index])
      const viewport = page.getViewport({ scale })
      const { width: w, height: h } = viewport
      const [a, b, c, d, e, f] = { 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, h, 0], 180: [-1, 0, 0, -1, w, h], 270: [0, -1, 1, 0, 0, w] }[turn]
      const transform = [a, b, c, d, e - left*scale, f - top*scale]
      await page.render({ canvas: fragment, canvasContext: fragment.getContext('2d'), viewport, transform }).promise
      ctx.drawImage(fragment, 0, y)
      y += heights[index] + gap
    } finally { page.cleanup() }
  }
  return output.toBuffer('image/png')
}
