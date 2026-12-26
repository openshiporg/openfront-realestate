// The showings board left open past a start time. Fake clock; no network, database or browser.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const test = require('node:test')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const ts = require('typescript')

const START = Date.parse('2035-01-08T20:00:00Z')
const MINUTE = 60_000

function load(fileName, ports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const out = {}
  Function('exports', 'require', outputText)(out, name => ports[name] ?? {})
  return out
}

/** Real board and Confirm button; only React's hooks and the styling parts are stand-ins. */
function open(t, status, minutesBefore) {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: START - minutesBefore * MINUTE })
  const confirm = { state: { ok: false, message: '' }, pending: false }
  const stores = []
  const runtime = { 'react/jsx-runtime': require('react/jsx-runtime'), '@/lib/utils': { cn: () => '' } }
  const forms = load('features/platform/showings/components/ShowingActionForms.tsx', {
    ...runtime, react: { useActionState: () => [confirm.state, () => {}, confirm.pending], useEffect() {} },
    '@/components/ui/button': { Button: ({ children, disabled }) => createElement('button', { disabled }, children) },
  })
  const { ShowingBoard } = load('features/platform/showings/components/ShowingBoard.tsx', {
    ...runtime, react: { useSyncExternalStore: (subscribe, snapshot) => { stores.push(subscribe); return snapshot() } },
    'next/link': { default: 'a' }, './ShowingActionForms': forms,
    '@/features/lib/date-time': load('features/lib/date-time.ts'), '@/features/lib/money': load('features/lib/money.ts'),
    '../../components/PlatformUI': { DataTable: ({ children }) => createElement('table', null, createElement('tbody', null, children)), Td: 'td', StatusCell: 'span' },
    '../../components/styles': { trackItemClass: () => '' },
    '../lib/labels': load('features/platform/showings/lib/labels.ts'), '../../leads/lib/labels': { label: () => '' },
  })
  const showings = [{ id: 'one', status, scheduledStart: new Date(START).toISOString(), property: { state: 'TX', title: 'Loft', price: '1' } }]
  const versions = { one: { expectedStatus: 'requested', expectedUpdatedAt: 'then', expectedRevision: 'a' } }
  const view = () => {
    const html = renderToStaticMarkup(createElement(ShowingBoard, { showings, versions }))
    return { html, actions: [...new Set([...html.matchAll(/>(Confirm|Review|Record outcome|Updating…|Refresh to check)</g)].map(match => match[1]))], passed: /Time passed/.test(html) }
  }
  view()
  let ticks = 0
  const stops = stores.map(subscribe => subscribe(() => { ticks += 1 }))
  return { confirm, view, ticks: () => ticks, close: () => stops.forEach(stop => stop()) }
}

test('the open board notices the start time within a minute, and stops when closed', t => {
  const board = open(t, 'requested', 5)
  t.mock.timers.tick(MINUTE)
  assert.ok(board.ticks() > 0)
  board.close()
  const before = board.ticks()
  t.mock.timers.tick(10 * MINUTE)
  assert.equal(board.ticks(), before)
})

test('a request offers Confirm until its start time, then Review', t => {
  const board = open(t, 'requested', 1)
  t.mock.timers.tick(MINUTE - 1000)
  assert.deepEqual(board.view().actions, ['Confirm'])
  assert.equal(board.view().passed, false)
  t.mock.timers.tick(1000)
  assert.deepEqual(board.view().actions, ['Review'])
  t.mock.timers.tick(1000)
  assert.equal(board.view().passed, true)
})

test('a scheduled showing offers Record outcome from its start time', t => {
  const board = open(t, 'scheduled', 1)
  assert.deepEqual(board.view().actions, [])
  t.mock.timers.tick(MINUTE)
  assert.deepEqual(board.view().actions, ['Record outcome'])
})

test('a confirmation in progress, unconfirmed or refused stays visible past the start time', t => {
  const board = open(t, 'requested', -1)
  board.confirm.pending = true
  assert.deepEqual(board.view().actions, ['Updating…'])
  board.confirm.pending = false
  board.confirm.state = { ok: false, uncertain: true, message: 'Could not confirm.' }
  assert.deepEqual(board.view().actions, ['Refresh to check'])
  assert.match(board.view().html, /Could not confirm\./)
  board.confirm.state = { ok: false, message: 'Refused.' }
  assert.deepEqual(board.view().actions, ['Review'])
  assert.match(board.view().html, /role="alert"[^>]*>Refused\./)
})
