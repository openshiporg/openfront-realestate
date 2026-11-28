import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LocalDateTime } from '@/features/platform/showings/components/LocalDateTime'
import { getCustomer, getCustomerPayments } from '../lib/data/account'
import { storefrontTitle } from '../lib/metadata'

export async function generateMetadata(): Promise<Metadata> {
  return { title: await storefrontTitle('Payments') }
}

const statusLabels: Record<string, string> = { pending: 'Waiting for payment', authorized: 'Processing', captured: 'Paid', refunded: 'Refunded', failed: 'Did not go through', unknown: 'Being checked' }
const statusTones: Record<string, string> = { pending: 'pending', authorized: 'pending', captured: 'active', refunded: 'closed', failed: 'cancelled', unknown: 'pending' }
const day: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }
const money = (minor: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100)

export default async function AccountPaymentsPage() {
  const customer = await getCustomer()
  if (!customer) notFound()
  const payments = await getCustomerPayments()

  return <>
    <header className="sf-account__head">
      <h1>Payments</h1>
    </header>
    {payments.error ? <p className="sf-message" role="alert">{payments.error}</p> : !payments.items.length ? (
      <div className="sf-state">
        <h2>No payments yet</h2>
        <p>Application fees and deposits you pay while signed in appear here with their status.</p>
      </div>
    ) : (
      <ul className="sf-trips">
        {payments.items.map(payment => (
          <li key={payment.id} className="sf-trip">
            <div>
              <h2><span className="sf-num">{money(payment.amountMinor, payment.currency)}</span> · {payment.purpose}</h2>
              <p className="sf-trip__meta">
                <span className="sf-plate" data-tone={statusTones[payment.status] || 'closed'}>{statusLabels[payment.status] || 'Requested'}</span>
                {payment.listingTitle ? <span>{payment.listingTitle}</span> : null}
                <span>{payment.paidAt ? 'Paid ' : 'Requested '}<LocalDateTime className="sf-num" value={payment.paidAt || payment.requestedAt} options={day} /></span>
              </p>
            </div>
            <div className="sf-trip__actions">
              <Link className={payment.canPay ? 'sf-btn sf-btn--primary' : 'sf-link'} href={`/pay/${encodeURIComponent(payment.token)}`}>{payment.canPay ? 'Pay now' : 'View receipt'}</Link>
            </div>
          </li>
        ))}
      </ul>
    )}
  </>
}
