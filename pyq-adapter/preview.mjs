// Local smoke-test UI. No uploads, persistent data, or access to the app database.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { openPapers } from './source.mjs'
import { rollover, current, openSlot, submit } from './day.mjs'
const bank = await openPapers(process.argv[2])
const html = readFileSync(new URL('./preview.html', import.meta.url))
let state = rollover(bank)
const expire = () => { state = rollover(bank, state) }
setInterval(expire, 1000).unref()
let busy = false
const server = createServer(async (req,res) => {
  const host = '127.0.0.1:' + server.address().port
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  function reply(status, data) {
    res.writeHead(status, { 'Content-Type':'application/json' })
    res.end(JSON.stringify(data))
  }
  if (req.headers.host !== host) return reply(403,{})
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' })
    return res.end(html)
  }
  if (req.method !== 'POST' || req.url !== '/quiz' || req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json') return reply(403,{})
  if (busy) return reply(409,{error:'Another request is running. Please refresh.'})
  busy = true
  try {
    let body = ''
    for await (const part of req) {
      if (body.length + part.length > 512) return reply(413,{})
      body += part
    }
    const input = JSON.parse(body)
    expire()
    if (input.action === 'references') return reply(200,bank.references())
    if (input.action === 'reference') {
      if (!Number.isSafeInteger(input.index)) return reply(400,{})
      const png = await bank.renderReference(input.index)
      return reply(200,{image:png.toString('base64')})
    }
    if (input.action === 'show') {
      const q = current(bank,state)
      if (q.done) return reply(200,{done:true,correct:state.totals.correct})
      const png = await bank.render(q.index)
      expire()
      state = openSlot(state,q.date,q.slot)
      return reply(200,{date:q.date,slot:q.slot,item:q.item,image:png.toString('base64')})
    }
    if (input.action === 'answer') {
      const output = submit(bank,state,input.date,input.slot,input.choice)
      state = output.state
      return reply(200,output.result)
    }
    reply(400,{})
  } catch (error) {
    reply(409,{error:'Could not load this question. Refresh to resume the current day.'})
  } finally { busy = false }
})
server.listen(0,'127.0.0.1', () => {
  console.log('Local preview   http://127.0.0.1:' + server.address().port + '/')
  console.log('Practice only. Close with Control+C. No progress saved.')
})
process.on('SIGINT', () => { server.close(); server.closeAllConnections(); bank.close() })
