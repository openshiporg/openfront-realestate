import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moreHomes } from './more-homes'

const home = (id: string, over: Partial<Parameters<typeof moreHomes>[0]> = {}) => ({ id, listingType: 'sale', neighborhood: 'Westlake Hills', city: 'Austin', price: '1000000', status: 'active', ...over })

test('never suggests the home being viewed', () => {
  assert.deepEqual(moreHomes(home('a'), [home('a'), home('b')]).map(item => item.id), ['b'])
})

test('same kind, then same neighbourhood, then closest price', () => {
  const picks = moreHomes(home('a'), [
    home('rent', { listingType: 'rent' }),
    home('far', { neighborhood: 'Downtown', price: '5000000' }),
    home('near', { neighborhood: 'Downtown', price: '1100000' }),
    home('same-area', { price: '3000000' }),
  ])
  assert.deepEqual(picks.map(item => item.id), ['same-area', 'near', 'far'])
})

test('homes that are sold or under contract go last', () => {
  const picks = moreHomes(home('a'), [home('sold', { status: 'sold' }), home('rent', { listingType: 'rent' })])
  assert.deepEqual(picks.map(item => item.id), ['rent', 'sold'])
})
