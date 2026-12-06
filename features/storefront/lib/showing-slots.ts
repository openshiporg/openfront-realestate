import { SHOWING_HOURS, zonedInputValue, zonedWallTimeToIso } from '@/features/lib/date-time'

export type BookedSlot = { startsAt: string; endsAt: string }
export type ShowingSlot = { value: string; start: number; taken: boolean }

export const SHOWING_DAYS_AHEAD = 14
const STEP_MINUTES = 30
/** A visitor cannot ask for a time less than an hour away. */
const LEAD_MS = 60 * 60_000

const pad = (value: number) => String(value).padStart(2, '0')

/** The next `count` calendar days in the listing's zone, as `YYYY-MM-DD`, starting today. */
export function showingDays(now: number, timeZone: string, count = SHOWING_DAYS_AHEAD): string[] {
  const [year, month, day] = zonedInputValue(now, timeZone).slice(0, 10).split('-').map(Number)
  return Array.from({ length: count }, (_, offset) => new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10))
}

/**
 * Half-hour start times on one day inside showing hours, in the listing's zone. Times that have passed
 * are left out; a time that overlaps a confirmed showing for the home is kept and marked taken.
 */
export function daySlots(day: string, timeZone: string, input: { now: number; durationMinutes: number; booked: readonly BookedSlot[] }): ShowingSlot[] {
  const booked = input.booked.map(slot => [Date.parse(slot.startsAt), Date.parse(slot.endsAt)] as const).filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end))
  const slots: ShowingSlot[] = []
  for (let minutes = SHOWING_HOURS.first * 60; minutes <= SHOWING_HOURS.last * 60; minutes += STEP_MINUTES) {
    const value = `${day}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
    const iso = zonedWallTimeToIso(value, timeZone)
    if (!iso) continue
    const start = Date.parse(iso)
    if (start < input.now + LEAD_MS) continue
    const end = start + input.durationMinutes * 60_000
    slots.push({ value, start, taken: booked.some(([from, to]) => start < to && end > from) })
  }
  return slots
}
