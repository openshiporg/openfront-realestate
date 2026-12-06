import { test } from 'node:test'
import assert from 'node:assert/strict'
import { customerShowingTime, showingTimeText } from './showing-time'

test('an unmoved showing shows the time the buyer asked for', () => {
  assert.deepEqual(customerShowingTime({ scheduledStart: '2026-11-03T15:00:00.000Z', requestedStart: '2026-11-03T15:00:00.000Z' }), { start: '2026-11-03T15:00:00.000Z', movedFrom: null })
})

test('a rescheduled showing shows the new time and where it moved from', () => {
  assert.deepEqual(customerShowingTime({ scheduledStart: '2026-11-04T17:30:00.000Z', requestedStart: '2026-11-03T15:00:00.000Z' }), { start: '2026-11-04T17:30:00.000Z', movedFrom: '2026-11-03T15:00:00.000Z' })
})

test('a missing current time falls back to the request', () => {
  assert.deepEqual(customerShowingTime({ scheduledStart: '', requestedStart: '2026-11-03T15:00:00.000Z' }), { start: '2026-11-03T15:00:00.000Z', movedFrom: null })
})

test('a showing reads in the home\'s time zone, not the viewer\'s', () => {
  const options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }
  assert.equal(showingTimeText('2026-12-09T16:30:00.000Z', 'America/Chicago', options), 'Wed, Dec 9, 10:30 AM CST')
  assert.equal(showingTimeText('2026-12-09T16:30:00.000Z', null, options), null)
  assert.equal(showingTimeText('not a time', 'America/Chicago', options), null)
  assert.equal(showingTimeText('2026-12-09T16:30:00.000Z', 'Not/AZone', options), null)
})
