import Link from 'next/link'
import { pillClass } from '../../components/styles'
import { DataTable, EmptyState, ErrorBanner, PlatformPage, StatusCell, Td } from '../../components/PlatformUI'
import { formatMoney } from '@/features/lib/money'
import { ViewerTime } from '@/features/dashboard/components/ViewerTime'
import { CheckStatusButton, RefundPaymentButton } from '../components/PaymentForms'
import { getViewerPermissions } from '../../lib/records'
import { getPayments, purposeLabels, statusLabels, statusTones } from '../lib/data'

const checkable = (payment: { providerPaymentId?: string | null; status: string }) => Boolean(payment.providerPaymentId) && !['refunded', 'failed'].includes(payment.status)
const refundable = (payment: { status: string; amountMinor: number; refundedMinor?: number | null }) => payment.status === 'captured' && payment.amountMinor > (payment.refundedMinor || 0)
const dollars = (minor: number, currency: string) => currency === 'USD' ? formatMoney((minor / 100).toFixed(2)) : `${(minor / 100).toFixed(2)} ${currency}`

export async function PaymentsPage() {
  const { payments, error } = await getPayments()
  const canSetUp = (await getViewerPermissions().catch(() => null))?.canManagePeople === true
  const paid = payments.filter(item => item.status === 'captured').reduce((sum, item) => sum + item.amountMinor - (item.refundedMinor || 0), 0)
  const review = payments.filter(item => item.status === 'unknown').length
  return (
    <PlatformPage
      crumbs={[{ label: 'Payments' }]}
      title="Payments"
      meta={!error && payments.length ? `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'} · ${dollars(paid, 'USD')} received${review ? ` · ${review} need review` : ''}` : null}
      actions={!canSetUp ? null : <Link href="/dashboard/platform/payment-providers" className={`${pillClass} inline-flex items-center text-sm font-medium`}>Payment providers</Link>}
    >
      {error ? <ErrorBanner>Payments could not be loaded. {error}</ErrorBanner> : payments.length ? (
        <div className="pb-16">
          <p className="mb-3 text-sm text-muted-foreground">Application fees, holding deposits, rent and agent fees. Earnest money is paid to escrow or title and is only recorded on the deal.</p>
          <DataTable label="Payments" head={[{ label: 'For' }, { label: 'Amount', className: 'text-right' }, { label: 'Status' }, { label: 'Listing', className: 'hidden md:table-cell' }, { label: 'Payer', className: 'hidden md:table-cell' }, { label: 'Created', className: 'hidden lg:table-cell' }, { label: <span className="sr-only">Actions</span>, className: 'hidden text-right sm:table-cell' }]}>
            {payments.map(payment => (
              <tr key={payment.id} className="transition-colors hover:bg-muted/30">
                <Td>
                  {purposeLabels[payment.purpose] || payment.purpose}
                  {/* Phones hide the Payer and Listing columns, so the row says who and what for here. */}
                  {payment.lead || payment.property ? <div className="mt-0.5 text-xs text-muted-foreground md:hidden">{[payment.lead?.name, payment.property?.title].filter(Boolean).join(' · ')}</div> : null}
                  {checkable(payment) || refundable(payment) ? <div className="mt-2 flex flex-wrap gap-2 sm:hidden">{checkable(payment) ? <CheckStatusButton paymentId={payment.id} /> : null}{refundable(payment) ? <RefundPaymentButton paymentId={payment.id} /> : null}</div> : null}
                </Td>
                <Td className="text-right tabular-nums">{dollars(payment.amountMinor, payment.currency)}</Td>
                <Td><StatusCell tone={statusTones[payment.status] || 'zinc'}>{statusLabels[payment.status] || payment.status}</StatusCell></Td>
                <Td className="hidden max-w-[14rem] truncate md:table-cell">{payment.property?.title || '—'}</Td>
                <Td className="hidden md:table-cell">{payment.lead ? <Link href={`/dashboard/platform/leads/${encodeURIComponent(payment.lead.id)}`} className="hover:underline">{payment.lead.name}</Link> : '—'}</Td>
                <Td className="hidden whitespace-nowrap lg:table-cell"><ViewerTime value={payment.createdAt} style="date" /></Td>
                <Td className="hidden text-right sm:table-cell"><div className="inline-flex gap-2">{checkable(payment) ? <CheckStatusButton paymentId={payment.id} /> : null}{refundable(payment) ? <RefundPaymentButton paymentId={payment.id} /> : null}</div></Td>
              </tr>
            ))}
          </DataTable>
        </div>
      ) : <EmptyState title="No payments yet">Application fees and requested payments appear here.</EmptyState>}
    </PlatformPage>
  )
}
