'use client'

import Link from 'next/link'
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { CalendarDays, CircleCheck } from 'lucide-react'
import { localDateTimeToIso, SHOWING_HOURS, withinShowingHours, zonedWallTimeToIso } from '@/features/lib/date-time'
import { daySlots, showingDays, type BookedSlot, type ShowingSlot } from '@/features/storefront/lib/showing-slots'
import { createShowingRequest } from '@/features/storefront/lib/data/showings'
import type { ShowingRequestState } from '@/features/storefront/lib/data/showingRequestResult'

const initialState: ShowingRequestState = { ok: false, message: '' }

const BROWSER_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const HOURS_LABEL = `${SHOWING_HOURS.first} AM to ${SHOWING_HOURS.last - 12} PM`

/** The picked time is the listing's local wall time when its zone is known, otherwise the browser's. */
function toIso(local: string, timeZone: string | null) {
  return timeZone ? zonedWallTimeToIso(local, timeZone) : localDateTimeToIso(local)
}

function timeProblem(local: string, timeZone: string | null, timeZoneName: string) {
  const iso = toIso(local, timeZone)
  if (!iso) return 'Choose a valid time.'
  const start = Date.parse(iso)
  if (start <= Date.now()) return 'Choose a time in the future.'
  if (!withinShowingHours(start, timeZone || BROWSER_ZONE)) return `Choose a time from ${HOURS_LABEL}${timeZoneName ? ` ${timeZoneName}` : ''}.`
  return ''
}

type Prefill = { name: string; email: string; phone: string } | null
type Day = { day: string; slots: ShowingSlot[] }

/** One shared empty list, so a home with no bookings does not rebuild its times on every render. */
const NO_BOOKED: readonly BookedSlot[] = []

const PARTS_OF_DAY: Array<[string, number, number]> = [['Morning', 0, 12], ['Afternoon', 12, 17], ['Evening', 17, 24]]
const slotHour = (slot: ShowingSlot) => Number(slot.value.slice(11, 13))
/** A calendar day is formatted at noon UTC so no zone can move it to its neighbour. */
const dayPart = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))

export function ShowingRequestForm({ propertyId, customer, accountHref, timeZone = null, timeZoneName = '', durationMinutes = 60, booked = NO_BOOKED }: { propertyId: string; customer: Prefill; accountHref: string; timeZone?: string | null; timeZoneName?: string; durationMinutes?: number; booked?: readonly BookedSlot[] }) {
  const [state, action, pending] = useActionState(createShowingRequest, initialState)
  const requestKey = useRef('')
  /** What was asked for, kept for the confirmation once the request is in. */
  const [sent, setSent] = useState('')
  const [showingType, setShowingType] = useState<'in_person' | 'virtual'>('in_person')
  const virtual = showingType === 'virtual'
  const [, startTransition] = useTransition()
  const [problem, setProblem] = useState('')
  const locked = pending || state.uncertain || state.ok

  // The open times for the next two weeks, in the home's own time zone. Built in the browser because they
  // depend on the current minute. The earliest open time starts chosen, so one tap is enough to book.
  const zone = timeZone || BROWSER_ZONE
  const scope = JSON.stringify([propertyId, timeZone, durationMinutes])
  const bookedKey = JSON.stringify(booked)
  const [picker, setPicker] = useState<{
    scope: string; bookedKey: string; days: Day[]; day: string; picked: string
  } | null>(null)
  useEffect(() => {
    const now = Date.now()
    const next = showingDays(now, zone).map(value => ({ day: value, slots: daySlots(value, zone, { now, durationMinutes, booked: JSON.parse(bookedKey) as BookedSlot[] }) }))
    const first = next.find(item => item.slots.some(slot => !slot.taken))
    setPicker(previous => {
      const current = next.find(item => item.day === previous?.day && item.slots.some(slot => !slot.taken))
      const day = current?.day || first?.day || next[0]?.day || ''
      // Only the initial load can preselect a time. Never move an existing visit.
      if (!previous) return { scope, bookedKey, days: next, day, picked: first?.slots.find(slot => !slot.taken)?.value || '' }
      const retain = previous.scope === scope && current?.slots.some(slot => !slot.taken && slot.value === previous.picked)
      return { scope, bookedKey, days: next, day, picked: retain ? previous.picked : '' }
    })
  }, [scope, zone, durationMinutes, bookedKey])
  // Do not expose the old hidden value between a props change and the effect.
  const ready = picker?.scope === scope && picker.bookedKey === bookedKey
  const { days, day, picked } = ready ? picker : { days: [], day: '', picked: '' }
  const noTimes = ready && !days.some(item => item.slots.some(slot => !slot.taken))
  const timeLabel = (slot: ShowingSlot) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(slot.start)
  const whenLabel = (slot?: ShowingSlot) => slot ? `${new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone }).format(slot.start)}${timeZoneName ? ` ${timeZoneName}` : ''}` : ''
  const openDay = days.find(item => item.day === day)
  const pickedSlot = days.flatMap(item => item.slots).find(slot => slot.value === picked)
  function chooseDay(next: Day) {
    if (!ready) return
    // Keep the same clock time on the new day when it is open; otherwise take that day's first open time.
    const same = next.slots.find(slot => !slot.taken && slot.value.slice(11) === picked.slice(11))
    setPicker({ ...picker, day: next.day, picked: (same || next.slots.find(slot => !slot.taken))?.value || '' })
    if (problem) setProblem('')
  }

  // Submitting through a transition (not the form action prop) keeps what the shopper typed when the server refuses it.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const local = String(formData.get('requestedStart') || '')
    if (!pickedSlot || pickedSlot.taken || local !== picked) {
      setProblem(noTimes ? 'No showing times are open for these dates.' : 'Choose a day and time.')
      return
    }
    const issue = (local ? timeProblem(local, timeZone, timeZoneName) : 'Choose a day and time.') || (!String(formData.get('email') || '').trim() && !String(formData.get('phone') || '').trim() ? 'Add an email or phone number.' : '')
    setProblem(issue)
    if (issue) return
    requestKey.current ||= crypto.randomUUID()
    formData.set('idempotencyKey', requestKey.current)
    setSent(`${whenLabel(pickedSlot)}${virtual ? ', video call' : ', in person'}`)
    formData.set('requestedStart', toIso(local, timeZone))
    startTransition(() => action(formData))
  }
  const message = problem || state.message

  // Once the request is in, the picker gives way to a plain record of what was asked for and what happens next.
  if (state.ok && !problem) {
    return (
      <div className="sf-sent" role="status">
        <CircleCheck aria-hidden />
        <h2>Request sent</h2>
        {sent ? <p className="sf-sent__when">Your selection on this form: {sent}</p> : null}
        <p>{state.message.replace(/^Request sent\.\s*/, '') || 'An advisor will contact you to confirm the time.'}</p>
        {customer
          ? <Link href="/account" className="sf-btn sf-btn--outline sf-btn--block">My showings</Link>
          : <Link href={accountHref} className="sf-btn sf-btn--outline sf-btn--block">Sign in to track showings</Link>}
      </div>
    )
  }

  return (
    <form onSubmit={submit} onChange={() => { if (problem) setProblem('') }} className="sf-form">
      <h2 className="sr-only">Request a showing</h2>
      <input type="hidden" name="propertyId" value={propertyId} />
      <fieldset disabled={locked} className="sf-form">
        <legend className="sr-only">Showing request details</legend>
        <div className="sf-track sf-track--block" role="radiogroup" aria-label="Visit type">
          <label><input type="radio" name="showingType" value="in_person" checked={!virtual} onChange={() => setShowingType('in_person')} /><span className="sf-track__item">In person</span></label>
          <label><input type="radio" name="showingType" value="virtual" checked={virtual} onChange={() => setShowingType('virtual')} /><span className="sf-track__item">Virtual</span></label>
        </div>
        {virtual ? <p className="sf-hint" style={{ marginTop: 0 }}>Video call. Your advisor emails the link once the time is confirmed.</p> : null}
        <div className="sf-slots">
          <p className="sf-slots__label" id="showing-day-label">Day{timeZoneName ? ` (${timeZoneName})` : ''}</p>
          <div className="sf-slots__days" role="radiogroup" aria-labelledby="showing-day-label">
            {days.map(item => {
              const open = item.slots.some(slot => !slot.taken)
              return (
                <button key={item.day} type="button" role="radio" aria-checked={item.day === day} disabled={!open} className="sf-slots__day" onClick={() => chooseDay(item)} aria-label={`${dayPart(item.day, { weekday: 'long', month: 'long', day: 'numeric' })}${open ? '' : ', no times'}`}>
                  <span>{dayPart(item.day, { weekday: 'short' })}</span>
                  <b className="sf-num">{dayPart(item.day, { day: 'numeric' })}</b>
                  <span>{dayPart(item.day, { month: 'short' })}</span>
                </button>
              )
            })}
          </div>
          {openDay ? PARTS_OF_DAY.map(([label, from, to]) => {
            const slots = openDay.slots.filter(slot => slotHour(slot) >= from && slotHour(slot) < to)
            return slots.length ? (
              <div key={label} className="sf-slots__part" role="radiogroup" aria-label={`${label} times`}>
                <p className="sf-slots__label">{label}</p>
                <div className="sf-slots__times">
                  {slots.map(slot => (
                    <button key={slot.value} type="button" role="radio" aria-checked={slot.value === picked} disabled={slot.taken} className="sf-slots__time sf-num" onClick={() => { if (ready) setPicker({ ...picker, picked: slot.value }); if (problem) setProblem('') }} aria-label={slot.taken ? `${timeLabel(slot)}, booked` : undefined}>{timeLabel(slot)}</button>
                  ))}
                </div>
              </div>
            ) : null
          }) : null}
          <input type="hidden" name="requestedStart" value={picked} />
          <p id="showing-time-hint" className="sf-hint" aria-live="polite">
            {noTimes ? 'No showing times are open for these dates.' : pickedSlot ? whenLabel(pickedSlot) : days.length ? 'Choose a day and time.' : `${HOURS_LABEL}${timeZoneName ? `, ${timeZoneName}` : ''}`}
          </p>
        </div>
        <label><span>Name</span><input className="sf-field" name="name" required autoComplete="name" defaultValue={customer?.name || ''} /></label>
        <div className="sf-form-row">
          <label><span>Email</span><input className="sf-field" name="email" type="email" autoComplete="email" required={virtual} defaultValue={customer?.email || ''} /></label>
          <label><span>Phone</span><input className="sf-field" name="phone" type="tel" autoComplete="tel" defaultValue={customer?.phone || ''} /></label>
        </div>
        <p className="sf-hint">Email or phone required</p>
        <label><span>Notes</span><textarea className="sf-field" name="message" rows={3} aria-describedby="showing-notes-hint" /></label>
        <p id="showing-notes-hint" className="sf-hint">Already requested this time? This form cannot update earlier notes. Contact the brokerage instead of submitting again.</p>
      </fieldset>
      {message ? <p className={!problem && state.ok ? 'sf-message sf-message--success' : 'sf-message'} role="status">{message}</p> : null}
      <button className="sf-btn sf-btn--primary sf-btn--block" disabled={locked || !ready || noTimes}><CalendarDays aria-hidden /> {pending ? 'Sending…' : state.ok ? 'Request sent' : state.uncertain ? 'Request not confirmed' : 'Request showing'}</button>
      {customer
        ? <Link href="/account" className="sf-link">My showings</Link>
        : <Link href={accountHref} className="sf-link">Sign in to track showings</Link>}
    </form>
  )
}
