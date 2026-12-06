import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CircleCheck } from 'lucide-react'
import { LocalDateTime } from '@/features/platform/showings/components/LocalDateTime'
import { getCustomer } from '@/features/storefront/lib/data/account'
import { StorefrontFooter } from '@/features/storefront/components/StorefrontFooter'
import { StorefrontNav } from '@/features/storefront/components/StorefrontNav'
import { getBrokerageSettings } from '@/features/storefront/lib/data/settings'
import { getPublicPayment, payNow } from '@/features/storefront/lib/data/payments'

type PageProps = { params: Promise<{ token: string }>; searchParams: Promise<{ checkout?: string; notice?: string }> }

const paidOn: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
/** What the payer can expect after each kind of payment. */
const NEXT_STEP: Record<string, string> = {
  application_fee: 'Your application is with the brokerage. An advisor will contact you about next steps.',
  holding_deposit: 'Your deposit is with the brokerage. An advisor will contact you about next steps.',
}

const usd = (minor: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100)

export default async function PaymentPage({ params, searchParams }: PageProps) {
  const { token } = await params
  const query = await searchParams
  const settingsState = await getBrokerageSettings()
  if (settingsState.status !== 'ready') return null
  // Coming back from checkout (or opening the link again) asks the provider, so the page never trusts the URL alone.
  const payment = await getPublicPayment(token, query.checkout === 'return' || query.checkout === undefined)
  if (!payment) notFound()
  const paid = payment.status === 'captured'
  const settings = settingsState.settings
  const customer = paid ? await getCustomer() : null
  const notice = query.checkout === 'cancelled' ? 'Checkout was cancelled. You have not been charged.' : query.notice || ''

  return (
    <>
      <StorefrontNav settings={settings} />
      <main className="sf-container sf-section">
        <div className="sf-panel" style={{ maxWidth: '34rem', margin: '0 auto' }}>
          {paid ? <>
            <div className="sf-sent" role="status">
              <CircleCheck aria-hidden />
              <h1>Payment received</h1>
            </div>
            <p className="sf-signplate__price"><span className="sf-num">{usd(payment.amountMinor, payment.currency)}</span></p>
            <dl className="sf-facts sf-facts--pairs">
              <div><dt>Paid for</dt><dd>{payment.description}</dd></div>
              {payment.payerName ? <div><dt>Paid by</dt><dd>{payment.payerName}</dd></div> : null}
              {payment.paidAt ? <div><dt>Paid on</dt><dd><LocalDateTime value={payment.paidAt} options={paidOn} /></dd></div> : null}
              <div><dt>Paid to</dt><dd>{payment.brokerageName}</dd></div>
            </dl>
            {NEXT_STEP[payment.purpose] ? <p>{NEXT_STEP[payment.purpose]}</p> : null}
            {settings.publicPhone || settings.publicEmail ? (
              <p className="sf-hint" style={{ margin: 0 }}>Questions about this payment: {settings.publicPhone ? <a className="sf-link" href={`tel:${settings.publicPhone.replace(/[^+\d]/g, '')}`}>{settings.publicPhone}</a> : null}{settings.publicPhone && settings.publicEmail ? ' or ' : null}{settings.publicEmail ? <a className="sf-link" href={`mailto:${settings.publicEmail}`}>{settings.publicEmail}</a> : null}</p>
            ) : null}
          </> : <>
          <p className="sf-hint">{payment.brokerageName}</p>
          <h1>{payment.description}</h1>
          <p className="sf-signplate__price"><span className="sf-num">{usd(payment.amountMinor, payment.currency)}</span></p>
          {payment.payerName ? <p>For {payment.payerName}</p> : null}
          <p role="status" className={payment.status === 'failed' ? 'sf-message' : 'sf-message sf-message--neutral'}>{payment.statusMessage}</p>
          </>}
          {notice ? <p role="status" className="sf-message">{notice}</p> : null}
          {payment.canPay ? (
            <form action={payNow}>
              <input type="hidden" name="token" value={payment.token} />
              <button type="submit" className="sf-btn sf-btn--primary sf-btn--block">{payment.status === 'failed' ? 'Try again' : 'Pay securely'}</button>
            </form>
          ) : null}
          <p className="sf-prose__after" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem 1.5rem' }}>
            {customer ? <Link href="/account/payments" className="sf-link">My payments</Link> : null}
            <Link href="/listings" className="sf-link">Back to homes</Link>
          </p>
        </div>
      </main>
      <StorefrontFooter settings={settings} />
    </>
  )
}
