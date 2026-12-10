'use client'

import { useActionState, useEffect, useId } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { pillClass, pillPrimaryClass } from '../../components/styles'
import { attachSignedDocument, confirmDocumentStep } from '../actions/operations'
import { OpsDrawer } from './TaskForms'

type State = { ok: boolean; message: string; uncertain?: boolean }
const initial: State = { ok: false, message: '' }

/** Announces the result inside the action itself: the row re-renders into its next step as soon as the save lands, which would drop an effect-based toast. */
function announced(action: (state: State, form: FormData) => Promise<State>) {
  return async (previous: State, form: FormData) => {
    const result = await action(previous, form)
    if (result.message) { if (result.ok) toast.success(result.message); else toast.error(result.message) }
    return result
  }
}
const attachAnnounced = announced(attachSignedDocument)
const stepAnnounced = announced(confirmDocumentStep)

function useToast(state: State, onOk?: () => void) {
  useEffect(() => {
    if (state.ok) onOk?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
}

type Evidence = { eventType: string; document?: { id: string } | null; offer?: { id: string } | null; deal?: { id: string } | null }

/** Step order for offers: signed copy attached, then delivered, presented to the seller, acknowledged. */
const OFFER_STEPS: Array<[string, string]> = [['delivered', 'Delivered'], ['presented', 'Presented'], ['acknowledged', 'Acknowledged']]

function AttachForm({ target, onDone }: { target: { offerId?: string; dealId?: string }; onDone: () => void }) {
  const [state, action, pending] = useActionState(attachAnnounced, initial)
  const id = useId()
  useToast(state, onDone)
  return (
    <form action={action} encType="multipart/form-data" className="grid gap-3">
      {target.offerId ? <input type="hidden" name="offerId" value={target.offerId} /> : null}
      {target.dealId ? <input type="hidden" name="dealId" value={target.dealId} /> : null}
      <div className="space-y-1.5"><Label htmlFor={id}>Signed PDF</Label><Input id={id} name="signedDocument" type="file" accept="application/pdf,.pdf" required className="h-11 rounded-[6px] md:h-9" /></div>
      <p className="text-xs text-muted-foreground">We store the file and fingerprint it automatically. Nothing to type.</p>
      {!state.ok && state.message ? <p role="alert" className="text-sm text-destructive">{state.message}</p> : null}
      <div><Button type="submit" variant="ghost" size="sm" className={pillPrimaryClass} disabled={pending}>{pending ? 'Attaching…' : 'Attach signed PDF'}</Button></div>
    </form>
  )
}

function StepButton({ documentId, step, label, needsRecipient, primary }: { documentId: string; step: string; label: string; needsRecipient?: boolean; primary?: boolean }) {
  const [state, action, pending] = useActionState(stepAnnounced, initial)
  useToast(state)
  const id = useId()
  return (
    <form action={action} className="flex flex-wrap items-end gap-1.5">
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="step" value={step} />
      {needsRecipient ? (
        <>
          <div className="space-y-1"><Label htmlFor={`${id}-n`} className="text-xs">Delivered to</Label><Input id={`${id}-n`} name="recipientName" required placeholder="Name" className="h-9 w-36 rounded-[6px]" /></div>
          <div className="space-y-1"><Label htmlFor={`${id}-a`} className="text-xs">Email or phone</Label><Input id={`${id}-a`} name="recipientAddress" required placeholder="Email or phone" className="h-9 w-40 rounded-[6px]" /></div>
        </>
      ) : null}
      <Button type="submit" variant="ghost" size="sm" className={primary ? pillPrimaryClass : pillClass} disabled={pending}>{pending ? 'Saving…' : label}</Button>
      {!state.ok && state.message ? <p role="alert" className="basis-full text-xs text-destructive">{state.message}</p> : null}
      {state.ok && state.message ? <p role="status" className="basis-full text-xs text-emerald-700 dark:text-emerald-400">{state.message}</p> : null}
    </form>
  )
}

/** Paperwork for an offer: attach the signed PDF, then confirm each step with one click. */
export function OfferPaperwork({ offerId, events }: { offerId: string; events: Evidence[] }) {
  const mine = events.filter(event => event.offer?.id === offerId)
  const documentId = mine.find(event => event.document?.id)?.document?.id
  const done = new Set(mine.map(event => event.eventType))
  if (!documentId) return <OpsDrawer trigger="Attach signed PDF" title="Attach the signed offer">{close => <AttachForm target={{ offerId }} onDone={close} />}</OpsDrawer>
  const next = OFFER_STEPS.find(([step]) => !done.has(step))
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">Signed PDF attached{OFFER_STEPS.map(([step, label]) => done.has(step) ? ` · ${label} ✓` : '').join('')}</p>
      {next ? <StepButton key={next[0]} documentId={documentId} step={next[0]} label={`Mark ${next[1].toLowerCase()}`} needsRecipient={next[0] === 'delivered'} /> : <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Paperwork complete</p>}
    </div>
  )
}

/** Paperwork for the closing statement on a deal. */
export function ClosingPaperwork({ dealId, documents, events }: { dealId: string; documents: Array<{ id: string; documentType: string }>; events: Evidence[] }) {
  const statement = documents.find(document => document.documentType === 'closing_statement')
  if (!statement) return <OpsDrawer trigger="Attach closing statement" title="Attach the signed closing statement">{close => <AttachForm target={{ dealId }} onDone={close} />}</OpsDrawer>
  const done = new Set(events.filter(event => event.document?.id === statement.id).map(event => event.eventType))
  if (done.has('acknowledged')) return <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Closing paperwork complete</p>
  return <StepButton key="ack" documentId={statement.id} step="acknowledged" label="Mark acknowledged" needsRecipient />
}
