import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Bath, BadgeCheck, BedDouble, CalendarDays, Mail, Phone, Ruler } from 'lucide-react'
import { LocalDateTime } from '@/features/platform/showings/components/LocalDateTime'
import { BrokerageMark } from '@/features/storefront/components/BrokerageMark'
import { storeOwnMark } from '@/features/storefront/lib/store-mark'
import { SaveHomeButton } from '@/features/storefront/components/SaveHomeButton'
import { StickyShowingBar } from '@/features/storefront/components/StickyShowingBar'
import { StorefrontFooter } from '@/features/storefront/components/StorefrontFooter'
import { LocationMap } from '@/features/storefront/components/LocationMap'
import { StorefrontNav } from '@/features/storefront/components/StorefrontNav'
import { CompactSearch } from '@/features/storefront/components/CompactSearch'
import { listingPins } from '@/features/storefront/lib/map-pins'
import { MortgageEstimate } from '@/features/storefront/components/MortgageEstimate'
import { SearchSplit } from '@/features/storefront/components/SearchSplit'
import { estimatedMonthly } from '@/features/storefront/lib/mortgage'
import { getCustomer } from '@/features/storefront/lib/data/account'
import { getSavedPropertyIds } from '@/features/storefront/lib/data/saved'
import { getStorefrontListingBySlug, getStorefrontListings, type StorefrontProperty } from '@/features/storefront/lib/data/properties'
import { getBrokerageSettings } from '@/features/storefront/lib/data/settings'
import { ListingGallery } from '@/features/storefront/components/ListingGallery'
import { emailHref, formatLocation, formatPrice, formatPricePerSqFt, formatPriceShort, initials, listingAddress, listingStatusLabel, listingStatusPlate, listingTone, phoneHref, propertyTypeLabel, resultsHeading } from '@/features/storefront/lib/format'
import { formatMoney } from '@/features/lib/money'
import { stateTimeZone, timeZoneLabel } from '@/features/lib/date-time'
import { ListingActionPanel } from './ListingActionPanel'
import { storefrontOrigin } from '@/features/storefront/lib/metadata'
import { Photo } from '@/features/storefront/components/Photo'
import { HomePhotoFallback } from '@/features/storefront/components/HomePhotoFallback'
import { moreHomes } from '@/features/storefront/lib/more-homes'
import { listingFacts } from './ListingCard'

type ListingDetailProps = { params: Promise<{ slug: string }> }

export async function generateListingMetadata({ params }: ListingDetailProps): Promise<Metadata> {
  const { slug } = await params
  const result = await getStorefrontListingBySlug(slug)
  const listing = result.listing
  if (!listing) return { title: 'Page not found', robots: { index: false, follow: false } }
  const description = listing.shortDescription || `${formatPrice(listing)} · ${formatLocation(listing)}`
  // Relative paths resolve against the storefront layout's metadataBase. Link previews need a raster photo.
  const photo = [listing.imagePath, ...listing.media.filter(item => item.mediaType === 'photo').map(item => item.imagePath)]
    .find(path => path && /\.(?:jpe?g|png|webp)$/i.test(path))
  const images = photo ? [{ url: photo, alt: listing.title }] : undefined
  return {
    title: listing.title,
    description,
    alternates: { canonical: `/listings/${listing.slug}` },
    openGraph: { type: 'website', title: listing.title, description, url: `/listings/${listing.slug}`, ...(images ? { images } : {}) },
    twitter: { card: images ? 'summary_large_image' : 'summary', title: listing.title, description, ...(images ? { images } : {}) },
  }
}

/** Search engines read this to show the price, address and photo with the result. */
function listingJsonLd(listing: StorefrontProperty, photos: string[], seller: string, origin: URL | null) {
  const price = Number(listing.price)
  const absolute = (path: string) => origin ? new URL(path, origin).toString() : path
  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: listing.title,
    url: absolute(`/listings/${listing.slug}`),
    ...(listing.shortDescription || listing.description ? { description: listing.shortDescription || listing.description } : {}),
    ...(photos.length ? { image: photos.map(absolute) } : {}),
    ...(price > 0 ? { offers: { '@type': 'Offer', price, priceCurrency: 'USD', availability: 'https://schema.org/InStock', seller: { '@type': 'RealEstateAgent', name: seller } } } : {}),
    mainEntity: {
      '@type': listing.listingType === 'rent' ? 'Accommodation' : 'SingleFamilyResidence',
      address: { '@type': 'PostalAddress', streetAddress: [listing.addressLine1, listing.addressLine2].filter(Boolean).join(' '), addressLocality: listing.city, addressRegion: listing.state, ...(listing.postalCode ? { postalCode: listing.postalCode } : {}), addressCountry: 'US' },
      ...(listing.latitude != null && listing.longitude != null ? { geo: { '@type': 'GeoCoordinates', latitude: listing.latitude, longitude: listing.longitude } } : {}),
      ...(listing.bedrooms ? { numberOfBedrooms: listing.bedrooms } : {}),
      ...(Number(listing.bathrooms) > 0 ? { numberOfBathroomsTotal: Number(listing.bathrooms) } : {}),
      ...(listing.squareFeet ? { floorSize: { '@type': 'QuantitativeValue', value: listing.squareFeet, unitCode: 'FTK' } } : {}),
      ...(listing.yearBuilt ? { yearBuilt: listing.yearBuilt } : {}),
    },
  }
}

function positiveMoney(value?: string | null) {
  try {
    return value && Number(value) > 0 ? formatMoney(value) : ''
  } catch {
    return ''
  }
}

/** Future dates only; a date that has passed reads "Now" for a live listing and is dropped otherwise. */
function availability(value: string | null | undefined, status: string) {
  const time = value ? Date.parse(value) : Number.NaN
  if (!Number.isFinite(time)) return ''
  if (time <= Date.now()) return status === 'active' ? 'Now' : ''
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(time))
}

const openHouseDay: Intl.DateTimeFormatOptions = { day: 'numeric' }
const openHouseMonth: Intl.DateTimeFormatOptions = { month: 'short' }
const openHouseTime: Intl.DateTimeFormatOptions = { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }

export default async function ListingDetailPage({ params }: ListingDetailProps) {
  const { slug } = await params
  const settingsState = await getBrokerageSettings()
  if (settingsState.status !== 'ready') return null
  const settings = settingsState.settings
  const [result, customer, nearby, origin] = await Promise.all([getStorefrontListingBySlug(slug), getCustomer(), getStorefrontListings(), storefrontOrigin()])
  const savedIds = customer ? await getSavedPropertyIds() : {}
  if (!result.listing && !result.error) notFound()
  const listing = result.listing

  if (!listing) {
    return (
      <>
        <StorefrontNav settings={settings} />
        <main className="sf-container sf-section">
          <div className="sf-state" role="alert">
            <h1>This home could not be loaded</h1>
            <p>Try again later.</p>
            <Link href="/listings" className="sf-btn sf-btn--primary">All homes</Link>
          </div>
        </main>
        <StorefrontFooter settings={settings} />
      </>
    )
  }

  const land = listing.propertyType === 'land'
  const hoaFee = positiveMoney(listing.hoaFee)
  const availableAt = availability(listing.availableAt, listing.status)
  const keyFacts: Array<[string, string]> = [
    ...(!land && listing.bedrooms ? [['Beds', String(listing.bedrooms)] as [string, string]] : []),
    ...(!land && Number(listing.bathrooms) > 0 ? [['Baths', String(Number(listing.bathrooms))] as [string, string]] : []),
    ...(listing.squareFeet ? [['Sq ft', listing.squareFeet.toLocaleString()] as [string, string]] : []),
    ...(listing.lotSizeSquareFeet ? [['Lot sq ft', listing.lotSizeSquareFeet.toLocaleString()] as [string, string]] : []),
    ...(listing.yearBuilt ? [['Built', String(listing.yearBuilt)] as [string, string]] : []),
  ]
  const facts: Array<[string, string]> = [
    ['Status', listingStatusLabel(listing.status)],
    ['Home type', propertyTypeLabel(listing.propertyType)],
    ...(listing.yearBuilt ? [['Year built', String(listing.yearBuilt)] as [string, string]] : []),
    ...(hoaFee ? [['HOA', `${hoaFee}/mo`] as [string, string]] : []),
    ...(availableAt ? [['Available', availableAt] as [string, string]] : []),
    ...(listing.neighborhood ? [['Neighborhood', listing.neighborhood] as [string, string]] : []),
    ...(listing.postalCode ? [['ZIP', listing.postalCode] as [string, string]] : []),
  ]
  const rental = listing.listingType === 'rent'
  const rentalTerms: Array<[string, string]> = rental ? [
    ...(listing.leaseTerm ? [['Lease term', listing.leaseTerm] as [string, string]] : []),
    ...(listing.securityDeposit ? [['Security deposit', formatMoney(String(listing.securityDeposit))] as [string, string]] : []),
    ...(listing.petPolicy ? [['Pets', listing.petPolicy] as [string, string]] : []),
    ...(listing.applicationFeeMinor ? [['Application fee', formatMoney((listing.applicationFeeMinor / 100).toFixed(2))] as [string, string]] : []),
  ] : []
  const extraPhotos = [...new Map(listing.media
    .filter(item => item.mediaType === 'photo' && item.imagePath && item.imagePath !== listing.imagePath)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(item => [item.imagePath, item])).values()]
  const photos = [
    ...(listing.imagePath ? [{ imagePath: listing.imagePath, altText: listing.title, caption: '' }] : []),
    ...extraPhotos.map(item => ({ imagePath: item.imagePath, altText: item.altText, caption: item.caption })),
  ].slice(0, 12)
  const perFoot = formatPricePerSqFt(listing)
  const nextOpenHouse = listing.openHouses.find(openHouse => Date.parse(openHouse.endsAt || openHouse.startsAt) > Date.now()) || null
  const agent = listing.assignedAgent
  const advisorEmail = agent?.email || settings.publicEmail
  const advisorPhone = agent?.phone || settings.publicPhone
  const emailLink = emailHref(advisorEmail)
  const phoneLink = phoneHref(advisorPhone)
  const accountHref = `/account?from=${encodeURIComponent(`/listings/${listing.slug}`)}`
  const prefill = customer ? { name: customer.name, email: customer.email, phone: customer.phone } : null
  const location = listing.neighborhood || listing.city
  const listingTimeZone = stateTimeZone(listing.state)

  const nearbyListings = [listing, ...nearby.listings.filter(item => item.id !== listing.id)]
  const suggested = moreHomes(listing, nearby.listings)
  const sameKind = suggested.length > 0 && suggested.every(item => item.listingType === listing.listingType)
  const pins = listingPins(nearbyListings, item => formatPriceShort(item), { fullPrice: formatPrice, savedIds })
  const hoaMonthly = Number(listing.hoaFee) > 0 ? Number(listing.hoaFee) : 0
  const price = Number(listing.price)
  const forSale = listing.listingType !== 'rent' && price > 0
  const monthly = forSale ? estimatedMonthly(price, hoaMonthly) : 0
  const placeLine = [listing.neighborhood, [listing.city, [listing.state, listing.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean)
  const statFacts: Array<[ReactNode, string, string]> = [
    ...(!land && listing.bedrooms ? [[<BedDouble key="i" aria-hidden />, String(listing.bedrooms), listing.bedrooms === 1 ? 'Bed' : 'Beds'] as [ReactNode, string, string]] : []),
    ...(!land && Number(listing.bathrooms) > 0 ? [[<Bath key="i" aria-hidden />, String(Number(listing.bathrooms)), Number(listing.bathrooms) === 1 ? 'Bath' : 'Baths'] as [ReactNode, string, string]] : []),
    ...(listing.squareFeet ? [[<Ruler key="i" aria-hidden />, listing.squareFeet.toLocaleString('en-US'), 'Sq Ft'] as [ReactNode, string, string]] : []),
    ...(land && listing.lotSizeSquareFeet ? [[<Ruler key="i" aria-hidden />, listing.lotSizeSquareFeet.toLocaleString('en-US'), 'Sq Ft lot'] as [ReactNode, string, string]] : []),
  ]

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listingJsonLd(listing, photos.map(photo => photo.imagePath), settings.businessName, origin)).replace(/</g, '\\u003c') }} />
      <StorefrontNav settings={settings} />
      <main className="sf-detail-page">
        <SearchSplit pins={pins} activeId={listing.id} variant="detail" signedIn={Boolean(customer)} overlay={<CompactSearch marketCity={settings.city} type={listing.listingType === 'rent' ? 'rent' : 'sale'} />}>
          <nav className="sf-crumbs" aria-label="Breadcrumb">
            <Link href={listing.listingType === 'rent' ? '/listings?type=rent' : '/listings?type=sale'}><ArrowLeft aria-hidden />{resultsHeading(listing.listingType === 'rent' ? 'rent' : 'sale', settings.city)}</Link>
            {location ? <Link href={`/listings?q=${encodeURIComponent(location)}`}>{location}</Link> : null}
          </nav>

          <ListingGallery photos={photos} title={listing.title} plaque={formatLocation(listing)} />

          <div className="sf-detail-head">
            <section className="sf-detail-head__main" aria-labelledby="listing-title" data-saved={savedIds[listing.id] ? true : undefined}>
              <div className="sf-detail-head__status">
                <p className="sf-detail-head__kind" data-tone={listingTone(listing.status)}>{[listingStatusPlate(listing), propertyTypeLabel(listing.propertyType)].filter(Boolean).join(' · ')}</p>
                <SaveHomeButton className="sf-detail-head__save" propertyId={listing.id} title={listing.title} slug={listing.slug} savedId={savedIds[listing.id] || null} signedIn={Boolean(customer)} />
              </div>
              <h1 id="listing-title" className="sf-detail-head__title">
                {listingAddress(listing)}
                {listing.status === 'active' ? <BadgeCheck aria-label="Active listing" className="sf-detail-head__verified" /> : null}
              </h1>
              {placeLine.length ? <p className="sf-detail-head__place">{placeLine.map((line, index) => <span key={index}>{line}{index < placeLine.length - 1 ? ',' : ''}</span>)}</p> : null}
              <p className="sf-detail-head__price sf-num">{formatPrice(listing)}</p>
              <div className="sf-detail-head__stats">
                {statFacts.map(([icon, value, unit]) => <span key={unit}>{icon}<span className="sf-num">{value}</span> {unit}</span>)}
                {monthly ? <span className="sf-chip sf-num">Est. ${monthly.toLocaleString('en-US')}/mo</span> : perFoot ? <span className="sf-chip sf-num">{perFoot}/sq ft</span> : null}
              </div>
              {nextOpenHouse ? (
                <p className="sf-detail-head__openhouse">
                  <CalendarDays aria-hidden />
                  <span>Open house <LocalDateTime value={nextOpenHouse.startsAt} options={openHouseTime} /></span>
                </p>
              ) : null}
              {listing.virtualTourUrl ? <a href={listing.virtualTourUrl} className="sf-link" target="_blank" rel="noopener noreferrer">Virtual tour <ArrowUpRight aria-hidden /></a> : null}
            </section>

            <aside className="sf-detail-head__agent" aria-label="Listing agent">
              <div className="sf-agent-card">
                {agent
                  ? agent.imagePath ? <Photo src={agent.imagePath} sizes="96px" lazy={false} /> : <span className="sf-agent__initials" aria-hidden>{initials(agent.name)}</span>
                  : storeOwnMark(settings.logoIcon)
                    ? <span className="sf-agent-card__mark" aria-hidden><BrokerageMark className="" logoIcon={settings.logoIcon} logoColor={settings.logoColor} /></span>
                    : <span className="sf-agent__initials" aria-hidden>{initials(settings.businessName)}</span>}
                <div>
                  <strong>{agent ? agent.name : settings.businessName}</strong>
                  <span>{agent ? agent.brokerageTitle || 'Listing agent' : 'Contact the office'}</span>
                  {agent?.licenseNumber ? <span className="sf-num">License {agent.licenseNumber}</span> : null}
                  <span className="sf-agent-card__links">
                    {phoneLink ? <a href={phoneLink} aria-label={`Call ${advisorPhone}`}><Phone aria-hidden /><span className="sf-num">{advisorPhone}</span></a> : null}
                    {emailLink ? <a href={emailLink} aria-label={`Email ${advisorEmail}`}><Mail aria-hidden /></a> : null}
                  </span>
                </div>
              </div>
              <div className="sf-agent-card__actions">
                <a href="#showing" className="sf-btn sf-btn--primary">Request a showing <CalendarDays aria-hidden /></a>
                <a href="#ask" className="sf-btn sf-btn--outline">{listing.listingType === 'rent' ? 'Ask about applying' : 'Message agent'}</a>
              </div>
              {rental && listing.applicationFeeMinor ? <a href="#apply" className="sf-link sf-agent-card__apply">Apply for this rental</a> : null}
            </aside>
          </div>

          <div className="sf-detail-body">
            <div className="sf-detail-body__main">
              {listing.description || listing.shortDescription ? (
                <section className="sf-prose">
                  <h2>About this home</h2>
                  <p>{listing.description || listing.shortDescription}</p>
                </section>
              ) : null}

              {listing.openHouses.length ? (
                <section className="sf-prose">
                  <h2>Open houses</h2>
                  <ul className="sf-openhouses">
                    {listing.openHouses.map(openHouse => (
                      <li key={openHouse.id} className="sf-openhouse">
                        <span className="sf-openhouse__date" aria-hidden><LocalDateTime value={openHouse.startsAt} options={openHouseMonth} /><b><LocalDateTime value={openHouse.startsAt} options={openHouseDay} /></b></span>
                        <div>
                          <strong>{openHouse.title}</strong>
                          <p><LocalDateTime value={openHouse.startsAt} options={openHouseTime} />{openHouse.hostName ? <>, hosted by {openHouse.hostName}</> : null}</p>
                          <a className="sf-link" href={`/calendar/open-house/${encodeURIComponent(listing.slug)}/${encodeURIComponent(openHouse.id)}`}>Add to calendar</a>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {rentalTerms.length ? (
                <section className="sf-prose">
                  <h2>Rental terms</h2>
                  <dl className="sf-facts">
                    {rentalTerms.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                  </dl>
                </section>
              ) : null}

              <LocationMap pins={pins} activeId={listing.id} place={placeLine.join(' · ')} signedIn={Boolean(customer)} />

              <section className="sf-prose">
                <h2>Details</h2>
                <dl className="sf-facts">
                  {[...keyFacts.filter(([label]) => label === 'Lot sq ft'), ...facts].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>
              </section>
            </div>

            <div className="sf-detail-body__aside">
              {forSale ? <MortgageEstimate price={price} hoaMonthly={hoaMonthly} /> : null}
              <ListingActionPanel applicationFee={rental && listing.applicationFeeMinor ? { label: formatMoney((listing.applicationFeeMinor / 100).toFixed(2)) } : null} propertyId={listing.id} intent={listing.listingType === 'rent' ? 'rent' : 'buy'} customer={prefill} accountHref={accountHref} timeZone={listingTimeZone} timeZoneName={listingTimeZone ? timeZoneLabel(listingTimeZone) : ''} durationMinutes={listing.showingDurationMinutes} booked={listing.bookedShowings} />
            </div>

            {suggested.length ? (
              <section className="sf-prose sf-more" aria-labelledby="more-homes-title">
                <div className="sf-more__head">
                  <h2 id="more-homes-title">{sameKind ? (listing.listingType === 'rent' ? 'More homes for rent' : 'More homes for sale') : 'More homes'}</h2>
                  <Link href={sameKind ? `/listings?type=${listing.listingType === 'rent' ? 'rent' : 'sale'}` : '/listings'} className="sf-link">View all</Link>
                </div>
                <ul className="sf-more__list">
                  {suggested.map(item => (
                    <li key={item.id}>
                      <Link href={`/listings/${item.slug}`} className="sf-more__item">
                        <span className="sf-more__photo">
                          {item.imagePath ? <Photo src={item.imagePath} sizes="(min-width: 64rem) 9rem, 7rem" /> : <HomePhotoFallback label={listingAddress(item)} showLabel={false} />}
                        </span>
                        <span className="sf-more__text">
                          <strong className="sf-num">{formatPrice(item)}</strong>
                          <span>{listingAddress(item)}</span>
                          <span className="sf-more__facts">{[...listingFacts(item).map(([value, unit]) => `${value} ${unit}`), item.neighborhood || item.city].filter(Boolean).join(' · ')}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </SearchSplit>
      </main>
      <StickyShowingBar>
        <div>
          <strong>{formatPrice(listing)}</strong>
          <span>{listingStatusPlate(listing)}</span>
        </div>
        <a href="#showing" className="sf-btn sf-btn--primary">Request a showing</a>
      </StickyShowingBar>
      <StorefrontFooter settings={settings} />
    </>
  )
}
