/**
 * HomePage for Dashboard 2 - Server Component
 * Follows Dashboard1's server-side rendering approach
 */

import React from 'react'
import Link from 'next/link'
import { ChevronRight, PlusIcon, Database } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { PageContainer } from '../../components/PageContainer'
import { getAdminMetaAction, getListCounts } from '../../actions'
import { cn } from '@/lib/utils'
import { keystonePartialQuery } from '@/features/dashboard/lib/keystoneClient'
import { getViewerPermissions } from '@/features/platform/lib/records'
import { basePath } from '../../lib/config'
import { LocalDateTime } from '@/features/platform/showings/components/LocalDateTime'

interface ListCardProps {
  list: any
  count?: number | null
  hideCreate?: boolean
}

function ListCard({ list, count, hideCreate = false }: ListCardProps) {
  const isSingleton = list.isSingleton || false
  const href = `/dashboard/${list.path}${isSingleton ? '/1' : ''}`

  return (
    <Card className={cn(
      'relative bg-gradient-to-bl from-background to-muted/80 shadow-xs hover:bg-muted transition-colors'
    )}>
      <Link href={href}>
        <CardContent className="p-4">
          <h3 className="text-sm font-semibold text-foreground">
            {list.label}
          </h3>
          <p className="mt-1 min-h-4 text-xs text-muted-foreground">
            {isSingleton 
              ? 'Singleton' 
              : typeof count === 'number'
                ? `${count} item${count !== 1 ? 's' : ''}`
                : null
            }
          </p>
        </CardContent>
      </Link>
      
      {!hideCreate && !isSingleton && (
        <Link 
          href={`/dashboard/${list.path}/create`}
          className="absolute top-3 right-3"
        >
          <Button
            variant="outline" 
            size="icon"
            className="size-11 md:size-7"
            title={`Add ${list.singular?.toLowerCase() || 'item'}`}
          >
            <PlusIcon className="h-4 w-4" />
            <span className="sr-only">Create new {list.label}</span>
          </Button>
        </Link>
      )}
    </Card>
  )
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <Database className="h-12 w-12 text-muted-foreground mb-4" />
      <h3 className="text-lg font-semibold mb-2">No lists configured</h3>
      <p className="text-muted-foreground">
        There are no data models configured in your admin interface.
      </p>
    </div>
  )
}

/** What is waiting for this person right now: one count per queue, each linking to its page. */
async function WorkQueue() {
  const can = await getViewerPermissions().catch(() => null)
  if (!can) return null
  const response = await keystonePartialQuery<Record<string, number>>(`query DashboardWorkQueue {
    newLeads: leadsCount(where: { status: { equals: new } })
    toConfirm: showingsCount(where: { status: { equals: requested } })
    openTasks: agentTasksCount(where: { status: { in: [open, in_progress, blocked] } })
    openDeals: dealsCount(where: { stage: { notIn: [closed_won, closed_lost] } })
    unpaid: paymentsCount(where: { status: { equals: pending } })
    activeListings: propertiesCount(where: { status: { equals: active } })
  }`)
  const counts: Partial<Record<string, number>> = response.success ? response.data : {}
  const queues = [
    { key: 'newLeads', label: 'New leads', hint: 'Not contacted yet', href: '/platform/leads?status=new', show: can.canManageLeads },
    { key: 'toConfirm', label: 'Showings to confirm', hint: 'Requested by customers', href: '/platform/showings', show: can.canManageShowings },
    { key: 'openTasks', label: 'Open tasks', hint: 'Not done yet', href: '/platform/tasks', show: can.canManageLeads },
    { key: 'openDeals', label: 'Open deals', hint: 'Not closed yet', href: '/platform/pipeline', show: can.canManageDeals },
    { key: 'unpaid', label: 'Payments waiting', hint: 'Link sent, not paid', href: '/platform/payments', show: can.canManageLeads && can.canManageDeals },
    { key: 'activeListings', label: 'Active listings', hint: 'On the storefront', href: '/platform/listings', show: can.canManageListings },
  ].filter(queue => queue.show && (queue.key === 'toConfirm' || typeof counts[queue.key] === 'number'))
  // A role with no work queues (an analyst) still gets a way to the one page it uses.
  const reports = can.canViewReports
  if (!queues.length && !reports) return null
  return (
    <section aria-labelledby="work-queue">
      <h2 id="work-queue" className="tracking-wide uppercase font-medium mb-2 text-muted-foreground text-sm">Today</h2>
      <ul className="grid grid-cols-2 xl:grid-cols-3 gap-2 md:gap-4">
        {queues.map(queue => (
          <li key={queue.key}>
            <Link href={`${basePath}${queue.href}`} className="flex h-full min-h-[5.5rem] flex-col rounded-lg border bg-card p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {typeof counts[queue.key] === 'number' ? (
                <span className="text-2xl font-semibold leading-none tabular-nums text-foreground">{counts[queue.key]}</span>
              ) : <span className="text-sm text-muted-foreground">Count unavailable</span>}
              <span className="mt-2 text-sm font-medium text-foreground">{queue.label}</span>
              <span className="text-xs text-muted-foreground">{queue.hint}</span>
            </Link>
          </li>
        ))}
        {reports ? (
          <li>
            <Link href={`${basePath}/platform/reports`} className="flex h-full min-h-[5.5rem] flex-col justify-center rounded-lg border bg-card p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="text-sm font-medium text-foreground">Reports</span>
              <span className="text-xs text-muted-foreground">Leads, showings, listings and commission</span>
            </Link>
          </li>
        ) : null}
      </ul>
    </section>
  )
}

type WaitingShowing = { id: string; scheduledStart: string; showingType: string | null; lead: { name: string } | null; property: { addressLine1: string } | null; assignedAgent: { name: string } | null }
type WaitingLead = { id: string; name: string; intent: string | null; createdAt: string; property: { addressLine1: string } | null }

const WAITING_ROWS = 5
const SHOWING_TIME: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }
const LEAD_TIME: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
const LEAD_INTENT: Record<string, string> = { buy: 'Buying', rent: 'Renting', sell: 'Selling', invest: 'Investing' }
const ROW = 'flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'

function WaitingList({ id, title, allHref, children }: { id: string; title: string; allHref: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-lg border bg-card">
      <div className="flex min-h-11 items-center justify-between gap-3 border-b px-4">
        <h2 id={id} className="text-sm font-semibold text-foreground">{title}</h2>
        <Link href={`${basePath}${allHref}`} className="-mr-2 flex min-h-11 items-center rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">View all</Link>
      </div>
      <ul className="divide-y">{children}</ul>
    </section>
  )
}

/** The people waiting for an answer: showing requests to confirm, then leads nobody has contacted. Each row opens the record. */
async function WaitingOnYou() {
  const can = await getViewerPermissions().catch(() => null)
  if (!can || (!can.canManageShowings && !can.canManageLeads)) return null
  const response = await keystonePartialQuery<{ showings: WaitingShowing[]; leads: WaitingLead[] }>(`query DashboardWaiting {
    ${can.canManageShowings ? `showings(where: { status: { equals: requested } }, orderBy: { scheduledStart: asc }, take: ${WAITING_ROWS}) { id scheduledStart showingType lead { name } property { addressLine1 } assignedAgent { name } }` : ''}
    ${can.canManageLeads ? `leads(where: { status: { equals: new } }, orderBy: { createdAt: desc }, take: ${WAITING_ROWS}) { id name intent createdAt property { addressLine1 } }` : ''}
  }`)
  const showingsUnavailable = can.canManageShowings && (!response.success || !Array.isArray(response.data.showings))
  const showings = response.success ? response.data.showings || [] : []
  const leads = response.success ? response.data.leads || [] : []
  if (!showingsUnavailable && !showings.length && !leads.length) return null
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {showingsUnavailable || showings.length ? (
        <WaitingList id="waiting-showings" title="Showings to confirm" allHref="/platform/showings">
          {showingsUnavailable ? <li className="px-4 py-3 text-sm text-muted-foreground">Showing requests unavailable</li> : null}
          {showings.map(showing => (
            <li key={showing.id}>
              <Link href={`${basePath}/platform/showings/${showing.id}`} className={ROW}>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">{showing.lead?.name || 'Customer'}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[showing.property?.addressLine1, showing.showingType === 'virtual' ? 'Virtual' : null, showing.assignedAgent?.name].filter(Boolean).join(' · ')}</span>
                </span>
                <LocalDateTime value={showing.scheduledStart} options={SHOWING_TIME} className="shrink-0 text-right text-xs tabular-nums text-foreground" />
              </Link>
            </li>
          ))}
        </WaitingList>
      ) : null}
      {leads.length ? (
        <WaitingList id="waiting-leads" title="New leads" allHref="/platform/leads?status=new">
          {leads.map(lead => (
            <li key={lead.id}>
              <Link href={`${basePath}/platform/leads/${lead.id}`} className={ROW}>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">{lead.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[LEAD_INTENT[lead.intent || ''], lead.property?.addressLine1].filter(Boolean).join(' · ') || 'General inquiry'}</span>
                </span>
                <LocalDateTime value={lead.createdAt} options={LEAD_TIME} className="shrink-0 text-right text-xs tabular-nums text-muted-foreground" />
              </Link>
            </li>
          ))}
        </WaitingList>
      ) : null}
    </div>
  )
}

export async function HomePage() {
  // Fetch admin meta server-side
  const adminMetaResponse = await getAdminMetaAction()
  
  if (!adminMetaResponse.success) {
    console.error('Failed to fetch admin meta:', adminMetaResponse.error)
    return (
      <PageContainer 
        title="Dashboard" 
        header={<h1 className="text-lg font-semibold md:text-2xl">Dashboard</h1>}
        breadcrumbs={[{ type: 'page' as const, label: 'Dashboard' }]}
      >
        <EmptyState />
      </PageContainer>
    )
  }

  const adminMeta = adminMetaResponse.data
  const lists = adminMeta?.lists || []
  // Lists are already enhanced with gqlNames from getAdminMetaAction
  const enhancedLists = lists.filter((list: any) => !list.isHidden)
  // The raw record lists are only for people who manage roles.
  const showRecords = (await getViewerPermissions().catch(() => null))?.canManageRoles === true

  // Fetch list counts server-side
  let countData: Record<string, number> = {}
  if (enhancedLists.length > 0) {
    const countResponse = await getListCounts(enhancedLists)
    if (countResponse.success && countResponse.data) {
      countData = countResponse.data
    }
  }

  const header = (
    <div className="flex flex-col">
      <h1 className="text-lg font-semibold md:text-2xl">Dashboard</h1>
    </div>
  )

  const breadcrumbs = [
    { type: 'page' as const, label: 'Dashboard' }
  ]

  if (enhancedLists.length === 0) {
    return (
      <PageContainer title="Dashboard" header={header} breadcrumbs={breadcrumbs}>
        <EmptyState />
      </PageContainer>
    )
  }

  return (
    <PageContainer title="Dashboard" header={header} breadcrumbs={breadcrumbs}>
      <div className="w-full max-w-4xl p-4 md:p-6 flex flex-col gap-8">
        <WorkQueue />
        <WaitingOnYou />
        {/* Raw record lists are for look-ups, not daily work, so they stay folded away. */}
{showRecords ?         <details className="group mb-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
            All records ({enhancedLists.length})
          </summary>
          
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 md:gap-4">
            {enhancedLists.map((list: any) => (
              <ListCard
                key={list.key}
                list={list}
                count={countData[list.key] ?? null}
                hideCreate={list.hideCreate ?? false}
              />
            ))}
          </div>
        </details> : null}
      </div>
    </PageContainer>
  )
}

export default HomePage