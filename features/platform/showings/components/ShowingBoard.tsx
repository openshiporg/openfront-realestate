'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { stateTimeZone } from '@/features/lib/date-time'
import { formatMoney as exactMoney, moneyToMinor } from '@/features/lib/money'
import { cn } from '@/lib/utils'
import { DataTable, StatusCell, Td } from '../../components/PlatformUI'
import { rowSingleActionLineClass, trackItemClass } from '../../components/styles'
import type { PlatformShowing } from '../actions/showings'
import { label, leadIntentLabels } from '../../leads/lib/labels'
import { showingStatusColors, showingStatusLabels, showingTypeLabels } from '../lib/labels'
import { ShowingStatusButton } from './ShowingActionForms'

const subscribe = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

/** The board stays open all day: re-read the clock so row actions change when a start time passes. */
const subscribeClock = (onTick: () => void) => {
  const timer = setInterval(onTick, 30_000)
  return () => clearInterval(timer)
}
const clockSnapshot = () => Math.floor(Date.now() / 1000) * 1000

export type ShowingVersion = { expectedStatus: string; expectedUpdatedAt: string; expectedRevision: string }

function formatMoney(value?: string | null, listingType?: string | null) {
  if (moneyToMinor(value || '0') <= 0n) return 'Price TBD'
  const formatted = exactMoney(value || '0')
  return listingType === 'rent' ? `${formatted}/mo` : formatted
}

const head = [
  { label: 'Time', className: 'hidden w-28 sm:table-cell' },
  { label: 'Listing' },
  { label: 'Status', className: 'hidden md:table-cell' },
  { label: 'Client', className: 'hidden md:table-cell' },
  { label: 'Agent', className: 'hidden lg:table-cell' },
  { label: <span className="sr-only">Action</span>, className: 'hidden w-px md:table-cell' },
]

function RowAction({ showing, version, href, now }: { showing: PlatformShowing; version?: ShowingVersion; href: string; now: number }) {
  if (showing.status === 'requested') {
    // A request whose time has passed cannot be confirmed; staff open it to reschedule or cancel.
    const review = <Link href={href} className={cn(trackItemClass(false), 'max-sm:h-11')}>Review</Link>
    return version
      ? <ShowingStatusButton showingId={showing.id} leadId={showing.lead?.id} status="scheduled" label="Confirm" {...version} replacement={Date.parse(showing.scheduledStart) > now ? undefined : review} />
      : review
  }
  if (showing.status === 'scheduled' && Date.parse(showing.scheduledStart) <= now) {
    return <Link href={href} className={cn(trackItemClass(false), 'max-sm:h-11')}>Record outcome</Link>
  }
  return null
}

/** Showings as a dense table grouped by day, in the viewer's own time zone once running in the browser. */
export function ShowingBoard({ showings, versions }: { showings: PlatformShowing[]; versions: Record<string, ShowingVersion> }) {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot)
  // A showing is an appointment at its property: use the property's zone (from its state); the viewer's zone only when unknown.
  // Viewer-zone text is empty until mounted, so no UTC text is ever shown.
  const now = useSyncExternalStore(subscribeClock, clockSnapshot, clockSnapshot)
  const zoneOf = (showing: PlatformShowing) => stateTimeZone(showing.property?.state) ?? undefined
  const formats = new Map<string, { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat; zone: Intl.DateTimeFormat }>()
  const formatsFor = (showing: PlatformShowing) => {
    const timeZone = zoneOf(showing) ?? (hydrated ? undefined : 'UTC')
    const key = timeZone ?? 'viewer'
    let found = formats.get(key)
    if (!found) {
      found = {
        day: new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone }),
        time: new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }),
        zone: new Intl.DateTimeFormat('en-US', { timeZoneName: 'short', timeZone }),
      }
      formats.set(key, found)
    }
    return found
  }
  const visible = (showing: PlatformShowing) => Boolean(zoneOf(showing)) || hydrated
  const groups: Array<{ day: string; items: PlatformShowing[]; shown: boolean }> = []
  for (const showing of showings) {
    const day = formatsFor(showing).day.format(new Date(showing.scheduledStart))
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.items.push(showing)
    else groups.push({ day, items: [showing], shown: visible(showing) })
  }

  return (
    <DataTable label="Showings" head={head}>
      {/* Keep each action mounted by showing ID, even when local days repeat or regroup. */}
      {groups.flatMap(group => [
          <tr key={`day:${group.items[0].id}`}>
            <th scope="colgroup" colSpan={6} className="border-b bg-muted/20 px-3 py-1.5 text-left text-xs font-semibold text-foreground">
              {group.shown ? group.day : ''}<span className="ml-2 font-medium tabular-nums text-muted-foreground">{group.items.length}</span>
            </th>
          </tr>,
          ...group.items.map(showing => {
            const { property, lead, assignedAgent: agent } = showing
            const start = new Date(showing.scheduledStart)
            const shown = visible(showing)
            const time = shown ? formatsFor(showing).time.format(start) : ''
            const zone = !shown ? undefined : formatsFor(showing).zone.formatToParts(start).find(part => part.type === 'timeZoneName')?.value
            const href = `/dashboard/platform/showings/${encodeURIComponent(showing.id)}`
            const past = showing.status === 'requested' && start.getTime() < now
            const status = <StatusCell tone={showingStatusColors[showing.status] || 'zinc'}>{label(showingStatusLabels, showing.status)}</StatusCell>
            const pastNote = past ? <span className="text-xs text-amber-700 dark:text-amber-400">Time passed</span> : null
            const action = <RowAction showing={showing} version={versions[showing.id]} href={href} now={now} />
            const hasAction = showing.status === 'requested' || (showing.status === 'scheduled' && start.getTime() <= now)
            return (
              <tr key={`showing:${showing.id}`} className="transition-colors hover:bg-muted/30">
                <Td className="hidden whitespace-nowrap py-2 sm:table-cell">
                  <span className="block text-sm font-semibold tabular-nums text-foreground">{time}</span>
                  <span className="text-xs text-muted-foreground">{zone ? `${zone} · ` : ''}{label(showingTypeLabels, showing.showingType, 'Showing')}</span>
                </Td>
                <Td className="min-w-0 max-w-80 py-2">
                  <Link href={href} className="block truncate font-medium text-foreground underline-offset-2 hover:underline max-sm:py-3 max-sm:-my-3">{property?.title || 'No listing'}</Link>
                  <span className="block truncate text-xs text-muted-foreground">
                    <span className="tabular-nums sm:hidden">{time} · </span>
                    {property ? <>{[property.addressLine1, property.city].filter(Boolean).join(', ')} · <span className="tabular-nums">{formatMoney(property.price, property.listingType)}</span></> : null}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground md:hidden">{lead?.name || 'No client'}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 md:hidden">{status}{pastNote}</span>
                  {hasAction ? <div className={rowSingleActionLineClass}>{action}</div> : null}
                </Td>
                <Td className="hidden py-2 md:table-cell">
                  {status}
                  {pastNote ? <span className="block">{pastNote}</span> : null}
                </Td>
                <Td className="hidden py-2 md:table-cell">
                  <span className="block text-[13px] text-foreground">{lead?.name || 'No client'}</span>
                  {lead ? <span className="text-xs text-muted-foreground">{label(leadIntentLabels, lead.intent, 'Intent unknown')}</span> : null}
                </Td>
                <Td className="hidden whitespace-nowrap py-2 text-[13px] lg:table-cell">{agent ? agent.name || 'Assigned' : <span className="text-muted-foreground">Unassigned</span>}</Td>
                <Td className="hidden py-2 text-right md:table-cell">{action}</Td>
              </tr>
            )
          }),
      ])}
    </DataTable>
  )
}
