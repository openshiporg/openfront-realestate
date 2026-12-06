import { test } from 'node:test'
import assert from 'node:assert/strict'
import { daySlots, showingDays } from './showing-slots'

const ZONE = 'America/Chicago'
// 2026-12-07 10:10 Central (16:10 UTC)
const NOW = Date.parse('2026-12-07T16:10:00.000Z')

test('days start today in the listing zone and run forward', () => {
  assert.deepEqual(showingDays(NOW, ZONE, 3), ['2026-12-07', '2026-12-08', '2026-12-09'])
  // 11 PM Central on the 7th is already the 8th in UTC; the listing's day still leads.
  assert.equal(showingDays(Date.parse('2026-12-08T05:00:00.000Z'), ZONE, 1)[0], '2026-12-07')
})

test('today offers only times at least an hour away, through 8 PM', () => {
  const slots = daySlots('2026-12-07', ZONE, { now: NOW, durationMinutes: 60, booked: [] })
  assert.equal(slots[0].value, '2026-12-07T11:30')
  assert.equal(slots.at(-1)?.value, '2026-12-07T20:00')
})

test('a full day runs 8 AM to 8 PM in half hours', () => {
  const slots = daySlots('2026-12-08', ZONE, { now: NOW, durationMinutes: 60, booked: [] })
  assert.equal(slots.length, 25)
  assert.equal(new Date(slots[0].start).toISOString(), '2026-12-08T14:00:00.000Z')
})

test('times overlapping a confirmed showing are marked taken', () => {
  const booked = [{ startsAt: '2026-12-08T16:00:00.000Z', endsAt: '2026-12-08T17:00:00.000Z' }] // 10 to 11 AM Central
  const taken = daySlots('2026-12-08', ZONE, { now: NOW, durationMinutes: 60, booked }).filter(slot => slot.taken).map(slot => slot.value.slice(11))
  assert.deepEqual(taken, ['09:30', '10:00', '10:30'])
})

test('a day that has passed offers nothing', () => {
  assert.deepEqual(daySlots('2026-12-06', ZONE, { now: NOW, durationMinutes: 60, booked: [] }), [])
})
