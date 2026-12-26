const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const test = require('node:test')
const ts = require('typescript')
const { renderToStaticMarkup } = require('react-dom/server')
const { createElement, Fragment } = require('react')

const file = 'features/platform/showings/screens/ShowingListPage.tsx'
const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
  fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
})

// The real page over a stand-in read; like the server, counts ignore the search and dates.
async function open(search, { requested = 0, showings = [], error = null } = {}) {
  const reads = []
  const ports = {
    'react/jsx-runtime': require('react/jsx-runtime'),
    'next/link': { __esModule: true, default: 'a' },
    '../../components/PlatformUI': {
      PlatformPage: ({ meta, children }) => createElement(Fragment, null, createElement('header', null, meta), children),
      EmptyState: ({ title, children }) => createElement('section', null, createElement('h2', null, title), children),
      ErrorBanner: ({ children }) => createElement('p', { role: 'alert' }, children),
      Pager: () => null, SearchField: () => null, trackItemClass: () => '',
    },
    '../../listings/components/FilterTabs': { FilterTabs: () => null },
    '../components/RangeSelect': { RangeSelect: () => null },
    '../components/ShowingBoard': { ShowingBoard: ({ showings }) => showings.map(showing => createElement('b', { key: showing.id }, showing.id)) },
    '../actions/showings': { getPlatformShowings: async (...args) => {
      reads.push(args.slice(0, 3))
      return { showings, error, pageInfo: null, stats: error ? null : { total: requested, requested, scheduled: 0, completed: 0, noShow: 0, cancelled: 0 } }
    } },
  }
  const out = {}
  Function('exports', 'require', outputText)(out, name => { assert.ok(name in ports, name); return ports[name] })
  const html = renderToStaticMarkup(await out.ShowingListPage({ searchParams: Promise.resolve(search) }))
  return { html, reads, title: html.match(/<h2>(.*?)<\/h2>/)?.[1], links: [...html.matchAll(/href="(.*?)"[^>]*>(.*?)<\/a>/g)].map(match => match.slice(1)) }
}

const whole = '/dashboard/platform/showings'
for (const [name, search, title] of [
  ['date range', { range: 'today' }, 'No showings to confirm match this date range'],
  ['search', { q: 'smith' }, 'No showings to confirm match this search'],
  ['search and date range', { q: 'smith', range: 'today' }, 'No showings to confirm match this search and date range'],
]) test(`requests hidden by the ${name} are not reported as an empty queue`, async () => {
  const view = await open(search, { requested: 2 })
  assert.match(view.html, /2 to confirm/)
  assert.equal(view.title, title)
  assert.deepEqual(view.links, [[whole, 'Show all 2 to confirm']])
  assert.deepEqual(view.reads, [['requested', search.range ?? 'all', search.q ?? '']])
})

test('a queue with nothing waiting says so, filtered or not', async () => {
  for (const search of [{}, { range: 'today' }, { q: 'smith' }]) {
    const view = await open(search)
    assert.match(view.html, /Nothing to confirm/)
    assert.equal(view.title, 'No showings to confirm')
    assert.equal(view.links[0][1], 'Upcoming showings')
  }
})

test('waiting requests, failed reads and other tabs are unchanged', async () => {
  const listed = await open({}, { requested: 1, showings: [{ id: 'showing-1', status: 'scheduled' }] })
  assert.match(listed.html, /<b>showing-1<\/b>/)
  assert.equal(listed.title, undefined)
  const failed = await open({ range: 'today' }, { error: 'Showings could not be loaded.' })
  assert.match(failed.html, /role="alert">Showings could not be loaded\./)
  assert.equal(failed.title, undefined)
  assert.equal((await open({ status: 'scheduled', range: 'today' }, { requested: 2 })).title, 'No scheduled showings in this range')
})
