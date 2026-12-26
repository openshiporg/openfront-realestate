const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const test = require('node:test')
const React = require('react')
const ts = require('typescript')

function load(fileName, ports = {}) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  assert.deepEqual(diagnostics, [])
  const out = {}
  Function('exports', 'require', outputText)(out, name => ports[name] ?? {})
  return out
}

const { ShowingBoard } = load('features/platform/showings/components/ShowingBoard.tsx', {
  react: { ...React, useSyncExternalStore: (_subscribe, _client, server) => server() },
  'react/jsx-runtime': require('react/jsx-runtime'), 'next/link': { default: 'a' },
  '@/features/lib/date-time': load('features/lib/date-time.ts'),
  '@/features/lib/money': load('features/lib/money.ts'),
  '../../components/PlatformUI': { DataTable: 'table', Td: 'td', StatusCell: 'span' },
  '../lib/labels': load('features/platform/showings/lib/labels.ts'), '../../leads/lib/labels': { label: () => '' },
})

// A refreshed table must not leave an old row behind or remount a surviving row's action.
function inspect(showings) {
  const table = ShowingBoard({ showings, versions: {} })
  const headings = [], rows = []
  function walk(children, path) {
    const siblings = new Set()
    React.Children.forEach(children, child => {
      assert.ok(!siblings.has(child.key), `duplicate sibling key: ${child.key}`)
      siblings.add(child.key)
      const identity = [...path, child.key]
      if (child.type === React.Fragment) return walk(child.props.children, identity)
      const cells = React.Children.toArray(child.props.children)
      if (cells[0].type === 'th') headings.push(cells[0].props.children[0])
      else rows.push({ identity, href: cells[1].props.children[0].props.href })
    })
  }
  walk(table.props.children, [])
  assert.deepEqual(rows.map(row => row.href), showings.map(s => `/dashboard/platform/showings/${s.id}`))
  return { headings, rows }
}

const showing = (id, state, minute) => ({
  id, status: 'requested', scheduledStart: `2035-12-29T05:${minute}:00Z`, property: { state, title: id, price: '1000' },
})
const a = showing('a', 'NY', '00'), b = showing('b', 'CA', '15'), c = showing('c', 'NY', '30')

test('a local day can recur in chronological order across property zones', () => {
  const full = inspect([a, b, c])
  assert.deepEqual(full.headings, ['Sat, Dec 29', 'Fri, Dec 28', 'Sat, Dec 29'])
  assert.deepEqual(inspect([b, c]).rows, full.rows.slice(1))
})

test('a showing keeps its row identity when its property zone becomes known', () => {
  const before = inspect([b, { ...c, property: { ...c.property, state: 'California' } }])
  const after = inspect([b, { ...c, property: { ...c.property, state: 'CA' } }])
  assert.deepEqual(before.headings, ['Fri, Dec 28', ''])
  assert.deepEqual(after.headings, ['Fri, Dec 28'])
  assert.deepEqual(after.rows[1], before.rows[1])
})
