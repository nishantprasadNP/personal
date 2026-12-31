// Optional pure functions for the local backend. No storage or background jobs.
// Write the returned state atomically in your EXISTING progress store.
const ist = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
})
export function studyDay(time = new Date()) {
  const parts = Object.fromEntries(ist.formatToParts(time).map(p => [p.type,p.value]))
  return [parts.year, parts.month, parts.day].join('-')
}
export function rollover(bank, last, now = new Date()) {
  const date = studyDay(now)
  if (last?.today.date === date) {
    if (last.today.poolVersion !== bank.status.poolVersion)
      throw new Error('The question pool changed. Restore the original PDFs before resuming this session.')
    return last
  }
  const totals = last ? { ...last.totals } : { shown: 0, attempted: 0, scored: 0, correct: 0 }
  return { totals, today: { date, poolVersion: bank.status.poolVersion,
    start: totals.shown, opened: false, choices: [] } }
}
function assertCurrent(state, date, slot) {
  if (state.today.date !== date || slot !== state.today.choices.length || slot >= 10)
    throw new Error('Stale question. Refresh your session.')
}
export function current(bank, state) {
  const { date, choices, start } = state.today
  const slot = choices.length
  if (slot >= 10) return { date, done: true }
  const index = bank.plan(start)[slot]
  return { date, slot, index, item: bank.describe(index) }
}
export function openSlot(state, date, slot) {
  assertCurrent(state, date, slot)
  if (state.today.opened) return state
  return { totals: { ...state.totals, shown: state.totals.shown+1 },
    today: { ...state.today, opened: true } }
}
export function submit(bank, state, date, slot, choice) {
  assertCurrent(state, date, slot)
  if (!state.today.opened) throw new Error('Open the question first')
  const { index } = current(bank, state)
  const result = bank.grade(index, choice)
  const t = state.totals
  return { result, state: {
    totals: { shown:t.shown, attempted:t.attempted+1, scored:t.scored+1,
      correct:t.correct + Number(result.correct) },
    today: { ...state.today, opened:false, choices:[...state.today.choices, choice] }
  } }
}
