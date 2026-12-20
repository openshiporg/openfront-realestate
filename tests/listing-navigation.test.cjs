const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

// Evaluate public link renderers without mounting map tiles or querying listing data.
function renderers(path, expose = '') {
  const fileName = `features/storefront/${path}.tsx`
  const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8') + expose, {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  })
  const modules = {
    react: require('react'), 'react/jsx-runtime': require('react/jsx-runtime'),
    'next/link': { default: 'a' },
    '@/features/storefront/lib/format': { listingAddress: item => item.title, formatPrice: () => '', listingStatusPlate: () => '', listingTone: () => '' },
  }
  const out = {}
  Function('exports', 'require', outputText)(out, id => modules[id] ?? {})
  return out
}

const { ListingCard } = renderers('screens/ListingCard')
const { PreviewCard } = renderers('components/ListingsMap', '\nexport { PreviewCard }')

function links(node) {
  if (Array.isArray(node)) return node.flatMap(links)
  if (!node?.props) return []
  return node.type === 'a' ? [node.props.href] : links(node.props.children)
}

for (const slug of ['oak-12', 'oak-12#4', 'north?unit=7', 'résidence/50% off', 'literal%23name']) {
  test(`public cards open one exact listing segment: ${slug}`, () => {
    const listing = { id: '1', title: 'Address', slug, status: 'active', openHouses: [] }
    const card = links(ListingCard({ listing }))
    const preview = links(PreviewCard({ pin: listing }))
    assert.equal(card.length, 2)
    assert.equal(preview.length, 1)
    for (const [href, hash] of [[card[0], ''], [card[1], '#showing'], [preview[0], '']]) {
      const url = new URL(href, 'https://example.org')
      assert.equal(url.search, '')
      assert.equal(url.hash, hash)
      assert.equal(url.pathname.split('/').length, 3)
      assert.equal(decodeURIComponent(url.pathname.split('/')[2]), slug)
    }
  })
}
