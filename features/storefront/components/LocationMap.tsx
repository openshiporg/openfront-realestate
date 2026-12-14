'use client'

import { ListingsMap, type MapPin } from './ListingsMap'

export function LocationMap({ pins, activeId, place, signedIn = false }: { pins: MapPin[]; activeId: string; place: string; signedIn?: boolean }) {
  if (!pins.some(pin => pin.id === activeId)) return null
  return (
    <section className="sf-prose sf-location" aria-labelledby="sf-location-title">
      <h2 id="sf-location-title">Location</h2>
      {place ? <p>{place}</p> : null}
      <div className="sf-location__map">
        <ListingsMap pins={pins} activeId={activeId} signedIn={signedIn} />
      </div>
    </section>
  )
}
