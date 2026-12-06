import type { StorefrontProperty } from './data/properties'

type Candidate = Pick<StorefrontProperty, 'id' | 'listingType' | 'neighborhood' | 'city' | 'price' | 'status'>

/**
 * The homes to suggest under a listing: same kind (for sale or for rent) first, then the same
 * neighbourhood, then the closest price. Homes that can no longer be toured go last.
 */
export function moreHomes<T extends Candidate>(current: Candidate, others: readonly T[], count = 3): T[] {
  const price = Number(current.price) || 0
  const open = (item: Candidate) => item.status === 'active' || item.status === 'coming_soon'
  const rank = (item: T) => [
    open(item) ? 0 : 1,
    item.listingType === current.listingType ? 0 : 1,
    current.neighborhood && item.neighborhood === current.neighborhood ? 0 : 1,
    current.city && item.city === current.city ? 0 : 1,
    price > 0 && Number(item.price) > 0 ? Math.abs(Number(item.price) - price) / price : Number.MAX_SAFE_INTEGER,
  ]
  return others
    .filter(item => item.id !== current.id)
    .map(item => ({ item, rank: rank(item) }))
    .sort((a, b) => { for (let i = 0; i < a.rank.length; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i]; return 0 })
    .slice(0, count)
    .map(entry => entry.item)
}
