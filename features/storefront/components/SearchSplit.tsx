'use client'

import { useState, type ReactNode } from 'react'
import { LayoutGrid, Map as MapIcon } from 'lucide-react'
import { ListingsMap, type MapPin } from './ListingsMap'
import { ResultsSheet } from './ResultsSheet'
import type { MapArea } from '../lib/map-area'

/** Render the listings without waiting for tiles. Map mode keeps the paired list and draggable sheet. */
export function SearchSplit({ pins, children, sheetLabel, footer, area = null, searchable = false, signedIn = false, heading, sort }: {
  pins: MapPin[]
  children: ReactNode
  heading: string
  sort?: ReactNode
  sheetLabel?: string
  footer?: ReactNode
  area?: MapArea | null
  searchable?: boolean
  signedIn?: boolean
}) {
  const [map, setMap] = useState(false)
  return (
    <>
      <div className="sf-market sf-container">
        <div>
          <h1>{heading}</h1>
          {sheetLabel ? <p>{sheetLabel}</p> : null}
        </div>
        {sort}
        <button className="sf-btn sf-btn--outline" type="button" aria-expanded={map} onClick={() => setMap(!map)}>
          {map ? <><LayoutGrid aria-hidden />Grid</> : <><MapIcon aria-hidden />Map</>}
        </button>
      </div>
      {map ? (
        <div className="sf-split" data-variant="results">
          <div className="sf-split__map">
            <ListingsMap pins={pins} area={area} searchable={searchable} signedIn={signedIn} />
          </div>
          <ResultsSheet label={sheetLabel} footer={footer}>{children}</ResultsSheet>
        </div>
      ) : <div className="sf-catalog sf-container">{children}</div>}
    </>
  )
}
