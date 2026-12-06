/** The time a buyer should see: the showing's current slot, plus the original ask when an advisor moved it. */
export function customerShowingTime(showing: { scheduledStart: string; requestedStart: string }) {
  const current = Date.parse(showing.scheduledStart), asked = Date.parse(showing.requestedStart)
  const start = Number.isFinite(current) ? showing.scheduledStart : showing.requestedStart
  const movedFrom = Number.isFinite(current) && Number.isFinite(asked) && current !== asked ? showing.requestedStart : null
  return { start, movedFrom }
}

/**
 * A showing's time as text in the home's own time zone, so the buyer reads the clock time they picked
 * wherever they are. Null when the zone is unknown; the caller then falls back to the viewer's zone.
 */
export function showingTimeText(value: string | null | undefined, timeZone: string | null | undefined, options: Intl.DateTimeFormatOptions) {
  const time = Date.parse(String(value || ''))
  if (!timeZone || !Number.isFinite(time)) return null
  try { return new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(time) } catch { return null }
}
