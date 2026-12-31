import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { identify, nextTen } from './source.mjs'
import { studyDay, rollover, openSlot, current, submit } from './day.mjs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const geo = require('./geography.json')
const quiz = require('./quiz.json')
const pages = require('./pages.json')
const bank = {
  status: { poolVersion:'test' }, plan: t => nextTen(t,78),
  describe: index => ({index}), grade: (_,choice) => ({correct:choice==='C'})
}
const before = new Date('2026-12-28T18:29:59.999Z')
const after = new Date('2026-12-28T18:30:00.000Z')

test('one day has ten distinct items, no repeat before the pool wraps', () => {
  const sequence = Array.from({length:8}, (_,i) => nextTen(10*i,78)).flat()
  assert.equal(new Set(sequence.slice(0,78)).size,78)
  assert.deepEqual(sequence.slice(78), [0,1])
  assert.equal(new Set(nextTen(77,78)).size,10)
  assert.throws(() => nextTen(0,9))
  assert.throws(() => nextTen(-1,78))
})
test('the same question can only be opened and answered once', () => {
  let s = rollover(bank, undefined, before)
  const { date,slot } = current(bank,s)
  assert.equal(s.totals.shown,0)
  assert.throws(() => submit(bank,s,date,slot,'C'))
  s = openSlot(s,date,slot)
  assert.equal(openSlot(s,date,slot),s)
  assert.equal(s.totals.shown,1)
  s = submit(bank,s,date,slot,'C').state
  assert.throws(() => submit(bank,s,date,slot,'C'))
  assert.equal(s.totals.correct,1)
  assert.equal(current(bank,s).index,1)
})
test('IST midnight drops all old responses and advances only past shown questions', () => {
  let s=rollover(bank,null,before)
  const date=studyDay(before)
  assert.equal(date,'2026-12-28')
  assert.equal(studyDay(after),'2026-12-29')
  s=submit(bank,openSlot(s,date,0),date,0,'A').state
  s=openSlot(s,date,1)
  assert.deepEqual(rollover(bank,structuredClone(s),before),s)
  const rolled=rollover(bank,s,after)
  assert.deepEqual(rolled.totals,{shown:2,attempted:1,scored:1,correct:0})
  assert.deepEqual(rolled.today.choices,[])
  assert.equal(rolled.today.opened,false)
  assert.equal(current(bank,rolled).index,2)
  assert.throws(()=>submit(bank,rolled,date,0,'A'))
  assert.equal(current(bank,rollover(bank,s,new Date('2027-01-08T00:00:00Z'))).index,2)
})
test('no eleventh question or invisible advance, no pool switch mid-session',()=>{
  let s=rollover(bank,undefined,before)
  assert.throws(()=>rollover({...bank,status:{poolVersion:'other'}},s,before))
  for(let i=0;i<10;i++){
    const {date,slot}=current(bank,s)
    s=submit(bank,openSlot(s,date,slot),date,slot,'C').state
  }
  assert(current(bank,s).done)
  assert.throws(()=>openSlot(s,s.today.date,10))
  assert.equal(current(bank,rollover(bank,s,after)).index,10)
})
test('linked Geography clips are unique and never touch the verified questions',()=>{
  const links=require('./geography-links.json')
  assert.equal(new Set(links.map(l=>l[0])).size,links.length)
  assert.equal(new Set(links.map(l=>l.slice(1,5).join('/'))).size,links.length)
  for(const [clip,year,stage,paper,number] of links){
    assert.equal(geo[clip][2],null)
    assert.equal(stage,geo[clip][0]<=32?'Prelims':'Mains')
    assert(pages.some(p=>p[0]===year&&p[1]===stage&&p[2]===paper))
    assert(number>=1&&number<=(stage==='Prelims'?100:20))
    assert(!(year===2025&&stage==='Prelims'))
  }
})
test('deduplicated references and verified Series A subset',()=>{
  assert.equal(pages.length,363)
  assert.equal(new Set(pages.map(p=>p.slice(0,4).join('/'))).size,363)
  assert.equal(quiz.length,78)
  assert.equal(new Set(quiz.map(q=>q.number)).size,78)
  assert.equal(geo.length,290)
  assert.equal(geo.filter(row=>row[2]).length,17)
  assert.equal(geo.filter(row=>row[0]<=32).length,160)
  const key=['BAABDCAAAACCBAB','CBDBCBCDDCCACCC','BCBAACDCBBCDCCB',
    'BCDDACCAACDDADB','DADCACCABDBCBAC','BAACDAABBAACDDA','DDCDADAAAB'].join('')
  for(const q of quiz){
    assert.equal(q.answer,key[q.number-1])
    for(const [p,b] of q.parts){
      const ref=pages.find(row=>row[4]===p)
      assert.deepEqual(ref.slice(0,3),[2025,'Prelims','GS I'])
      assert(b[0]>=0 && b[2]<=595 && b[1]>=0 && b[3]<=842 && b[0]<b[2] && b[1]<b[3])
    }
  }
  assert.deepEqual(quiz.filter(q=>q.parts.length>1).map(q=>q.number),[24,28,32,53,58,63,68])
  for(const [page,box,num] of geo.filter(r=>r[2])){
    assert(page>=24 && page<=28 && box[2]-box[0]<254)
    assert(quiz.some(q=>q.number===num))
  }
})
test('a matching filename cannot activate an unknown document',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'pyq-test-'))
  try{
    await writeFile(join(folder,'UPSC_Geography_PYQs_2016-2026(2).pdf'),'different')
    await assert.rejects(identify(folder),/No matching original/)
  }finally{await rm(folder,{recursive:true,force:true})}
})
