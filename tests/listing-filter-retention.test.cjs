const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

function load(file, imports, FormData) {
  const fileName = `features/storefront/${file}`
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  })
  assert.equal(diagnostics.length, 0)
  const out = {}
  Function('exports', 'require', 'FormData', outputText)(out, name => {
    assert.ok(Object.hasOwn(imports, name), name)
    return imports[name]
  }, FormData)
  return out
}

const { normalizeListingParams } = load('lib/data/properties.ts', {
  react: require('react'), '@/features/dashboard/lib/keystoneClient': {}, '@/features/storefront/lib/brokerage': {},
  './listingPagination': load('lib/data/listingPagination.ts', {}), '../map-area': load('lib/map-area.ts', {}),
})
const bounds = '-88,41,-87,42'

// Exercise the actual form and router callback with the successful controls a GET sends.
function render(raw) {
  const params = normalizeListingParams(raw)
  const controls = []
  const fields = new Map()
  let href
  const { ListingSearchForm } = load('components/ListingSearchForm.tsx', {
    react: { useEffect() {}, useRef: () => ({ current: fields }), useState: () => [false, () => {}], useTransition: () => [false, fn => fn()] },
    'react/jsx-runtime': require('react/jsx-runtime'), 'lucide-react': {},
    'next/navigation': { useRouter: () => ({ push: url => { href = url } }) },
  }, class { constructor(form) { return form } })
  const form = ListingSearchForm({ params })
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node?.props) return
    const { name, defaultValue, value, children } = node.props
    if (node.type === 'select') {
      const options = [children].flat(Infinity).filter(n => n?.type === 'option').map(n => n.props.value)
      const selected = options.includes(defaultValue) ? defaultValue : options[0]
      controls.push({ name, options, selected })
      if (name) fields.set(name, selected)
    } else if (node.type === 'input' && name) fields.set(name, value ?? defaultValue)
    walk(children)
  }
  walk(form)
  return { fields, controls, submit() {
    form.props.onSubmit({ preventDefault() {} })
    assert.ok(href.startsWith('/listings'))
    return Object.fromEntries(new URLSearchParams(href.split('?')[1]))
  } }
}

test('changing beds after Search this area keeps the map and city, not pagination', () => {
  const view = render({ bounds, city: 'Chicago', skip: '24', sort: 'newest' })
  view.fields.set('beds', '3')
  assert.deepEqual(view.submit(), { beds: '3', bounds, city: 'Chicago', sort: 'newest' })
})

test('unchanged trimmed location retains the area, a new place does not inherit it', () => {
  const view = render({ q: 'Loop', city: 'Chicago', bounds })
  view.fields.set('q', ' Loop ')
  assert.deepEqual(view.submit(), { q: 'Loop', city: 'Chicago', bounds })
  view.fields.set('q', 'Seattle')
  assert.deepEqual(view.submit(), { q: 'Seattle' })
})

test('valid large bed and bath minima stay selected on both layouts and survive another edit', () => {
  const view = render({ beds: '7', baths: '4' })
  for (const value of ['7', '4']) {
    const selected = view.controls.filter(control => control.selected === value)
    assert.equal(selected.length, value === '7' ? 2 : 1)
    for (const control of selected) assert.equal(control.options.filter(v => v === value).length, 1)
  }
  view.fields.set('propertyType', 'house')
  assert.deepEqual(view.submit(), { beds: '7', baths: '4', propertyType: 'house' })
})

test('rejected filters stay absent and standard choices remain unique', () => {
  assert.deepEqual(render({ bounds: 'invalid', beds: '21', baths: '-1' }).submit(), {})
  const view = render({ beds: '5', baths: '3' })
  assert.deepEqual(view.submit(), { beds: '5', baths: '3' })
  for (const { options } of view.controls) assert.equal(new Set(options).size, options.length)
})
