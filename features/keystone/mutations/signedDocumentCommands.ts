import crypto from 'node:crypto'
import type { Context } from '.keystone/types'

import { boundedIdempotencyKey } from '../lib/authorityEvidence'
import { decisionRows } from '../lib/commandContext'
import { commandText } from '../../lib/date-time'
import { pdfUpload } from './authorityCommands'
import { evidenceActorId, evidenceBrokerageId, evidenceRole, runControlledEvidenceCommand } from './controlledEvidenceCommand'

/**
 * Offer and closing paperwork the way a small brokerage works: attach the signed PDF (the server
 * computes its SHA-256), then confirm each step with one click. The server stamps who and when.
 * The records written are the same immutable document evidence events the acceptance and closing
 * checks already read, so nobody types a checksum, a timestamp or a reference.
 */

const MAX_BYTES = 10_000_000
const fail = (message: string) => ({ result: { ok: false, message, itemId: null }, event: null as never })
function clean(value: unknown) { return commandText(value) }
function digest(value: string) { return crypto.createHash('sha256').update(value).digest('hex') }

async function readPdf(input: any) {
  const upload = input ? await input : null
  if (!upload) return null
  if (!/\.pdf$/i.test(String(upload.filename || '')) && upload.mimetype !== 'application/pdf') throw new Error('Upload the signed document as a PDF.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of upload.createReadStream()) {
    size += chunk.length
    if (size > MAX_BYTES) throw new Error('The signed document must be under 10 MB.')
    chunks.push(Buffer.from(chunk))
  }
  const bytes = Buffer.concat(chunks)
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('That file is not a PDF.')
  return { bytes, filename: String(upload.filename || 'signed.pdf') }
}

async function actorName(sudo: any, actor: string) {
  const user = await sudo.query.User.findOne({ where: { id: actor }, query: 'name email' })
  return clean(user?.name) || clean(user?.email) || 'staff member'
}

async function addEvent(sudo: any, e: { brokerageId: string; documentId: string; dealId: string; offerId?: string; eventType: string; sha: string; recipients: unknown[]; channel: string; occurredAt: Date; actor: string; reference: string; keyBase: string; acknowledged?: boolean }) {
  return sudo.query.DocumentEvidenceEvent.createOne({
    data: {
      brokerage: { connect: { id: e.brokerageId } }, eventKey: `DE-${digest(`${e.documentId}:${e.keyBase}:${e.eventType}`).slice(0, 24)}`,
      document: { connect: { id: e.documentId } }, deal: { connect: { id: e.dealId } }, ...(e.offerId ? { offer: { connect: { id: e.offerId } } } : {}),
      eventType: e.eventType, documentSha256: e.sha, templateSha256: e.sha, certificateSha256: e.eventType === 'signed' ? e.sha : null,
      recipients: e.recipients, channel: e.channel, provider: 'Brokerage staff', providerReference: e.reference,
      occurredAt: e.occurredAt.toISOString(), acknowledgedAt: e.acknowledged ? e.occurredAt.toISOString() : null, acknowledgementReference: e.acknowledged ? e.reference : null,
      reason: '', actor: { connect: { id: e.actor } },
    },
    query: 'id',
  })
}

/** Attach the signed offer (offerId) or the signed closing statement (dealId). */
export async function attachSignedDocumentCommand(_root: unknown, { data }: { data: any }, context: Context) {
  const offerId = clean(data.offerId), dealIdInput = clean(data.dealId)
  const key = boundedIdempotencyKey(data.idempotencyKey)
  const kind = offerId ? 'offer' : 'closing_statement'
  if (!offerId && !dealIdInput) return { ok: false, message: 'Choose the offer or the deal.', itemId: null, replayed: false }
  let file
  try { file = await readPdf(data.signedDocument) } catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'Could not read that file.', itemId: null, replayed: false } }
  if (!file) return { ok: false, message: 'Choose the signed PDF to attach.', itemId: null, replayed: false }
  const sha = crypto.createHash('sha256').update(file.bytes).digest('hex')
  const brokerageId = evidenceBrokerageId(context) || ''
  const request = { offerId, dealId: dealIdInput, sha }
  return runControlledEvidenceCommand(context, {
    eventKey: `command:signed-document:${offerId || dealIdInput}:${key}`, lockKey: `evidence:signed:${offerId || dealIdInput}`, permission: 'canManageDeals', request,
    execute: async scoped => {
      const sudo = scoped.sudo() as any
      const actor = evidenceActorId(scoped)!
      const offer = offerId ? await sudo.query.Offer.findOne({ where: { id: offerId }, query: 'id offerNumber brokerage { id } deal { id title assignedAgent { id } }' }) : null
      const deal = offer ? offer.deal : await sudo.query.Deal.findOne({ where: { id: dealIdInput }, query: 'id title brokerage { id } assignedAgent { id }' })
      const owner = offer ? offer.brokerage?.id : deal?.brokerage?.id || null
      if (!deal || (offerId && !offer) || (offer ? owner : deal.brokerage?.id) !== brokerageId) return fail('That offer or deal was not found.')
      if (!evidenceRole(scoped).canManagePeople && deal.assignedAgent?.id !== actor) return fail('Only the assigned agent or a manager can attach paperwork to this deal.')
      const existing = await decisionRows(sudo.query.DealDocument, { where: { deal: { id: { equals: deal.id } }, documentType: { equals: kind } }, orderBy: [{ id: 'asc' }], query: 'id status' })
      if (kind === 'closing_statement' && existing.length) return fail('A closing statement is already attached to this deal.')
      if (kind === 'offer') {
        const used = await decisionRows(sudo.query.DocumentEvidenceEvent, { where: { offer: { id: { equals: offerId } } }, orderBy: [{ id: 'asc' }], query: 'id' })
        if (used.length) return fail('A signed copy is already attached to this offer.')
      }
      const now = new Date()
      const label = kind === 'offer' ? `Signed offer ${offer.offerNumber}` : `Closing statement ${deal.title}`
      const document = await sudo.query.DealDocument.createOne({
        data: {
          brokerage: { connect: { id: brokerageId } }, deal: { connect: { id: deal.id } }, uploadedBy: { connect: { id: actor } }, title: label, documentType: kind,
          status: 'signed', fileUrl: `uploaded:sha256:${sha}`, requiresSignature: true, signedAt: now.toISOString(),
          signedFile: { upload: pdfUpload(file.bytes, file.filename) },
        },
        query: 'id',
      })
      const who = await actorName(sudo, actor)
      const reference = `Attached by ${who} on ${now.toISOString()}`
      const base = { brokerageId, documentId: document.id, dealId: deal.id, offerId: offerId || undefined, sha, channel: 'other', actor, reference, keyBase: key }
      await addEvent(sudo, { ...base, eventType: 'generated', recipients: [], occurredAt: new Date(now.getTime() - 1) })
      const signed = await addEvent(sudo, { ...base, eventType: 'signed', recipients: [], occurredAt: now })
      const result = { ok: true, message: 'Signed PDF attached and fingerprinted.', itemId: document.id }
      return { result, event: { eventType: 'document_evidence.signed_attached', brokerageId, aggregateType: 'dealDocument', aggregateId: document.id, actorId: actor, action: 'signed', before: null, after: { ...result, documentSha256: sha, eventId: signed.id } } }
    },
  })
}

const OFFER_STEPS = ['delivered', 'presented', 'acknowledged'] as const

/** One click per step: delivered, presented, acknowledged (offers); acknowledged (closing statements). */
export async function confirmDocumentStepCommand(_root: unknown, { data }: { data: any }, context: Context) {
  const documentId = clean(data.documentId), step = clean(data.step), key = boundedIdempotencyKey(data.idempotencyKey)
  const name = clean(data.recipientName), address = clean(data.recipientAddress)
  const channel = ['email', 'portal', 'in_person', 'other'].includes(clean(data.channel)) ? clean(data.channel) : 'other'
  if (!documentId || !['delivered', 'presented', 'acknowledged'].includes(step)) return { ok: false, message: 'Choose which step to confirm.', itemId: null, replayed: false }
  if (name.length > 160 || address.length > 320) return { ok: false, message: 'Keep the name and contact short.', itemId: null, replayed: false }
  const brokerageId = evidenceBrokerageId(context) || ''
  const request = { documentId, step, name, address, channel }
  return runControlledEvidenceCommand(context, {
    eventKey: `command:document-step:${documentId}:${key}`, lockKey: `evidence:document:${documentId}`, permission: 'canManageDeals', request,
    execute: async scoped => {
      const sudo = scoped.sudo() as any
      const actor = evidenceActorId(scoped)!
      const document = await sudo.query.DealDocument.findOne({ where: { id: documentId }, query: 'id documentType brokerage { id } deal { id assignedAgent { id } }' })
      if (!document || document.brokerage?.id !== brokerageId || !document.deal) return fail('That document was not found.')
      if (!evidenceRole(scoped).canManagePeople && document.deal.assignedAgent?.id !== actor) return fail('Only the assigned agent or a manager can confirm steps on this deal.')
      const prior = await decisionRows(sudo.query.DocumentEvidenceEvent, { where: { document: { id: { equals: documentId } } }, orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], query: 'id eventType documentSha256 recipients channel offer { id } occurredAt' })
      const done = new Set(prior.map((event: any) => event.eventType))
      if (done.has('voided')) return fail('This document was voided; attach a new signed copy.')
      if (!done.has('signed')) return fail('Attach the signed PDF first.')
      if (done.has(step)) return fail('That step is already confirmed.')
      const isOffer = document.documentType === 'offer'
      if (!isOffer && !(document.documentType === 'closing_statement' && step === 'acknowledged')) return fail('Closing statements only need an acknowledgement.')
      if (isOffer) {
        const before = OFFER_STEPS[OFFER_STEPS.indexOf(step as any) - 1]
        if (before && !done.has(before)) return fail(`Confirm “${before}” first.`)
      }
      const sha = prior[0].documentSha256, offerId = prior.find((event: any) => event.offer?.id)?.offer?.id as string | undefined
      let recipients: Array<{ name: string; address: string; role: string }>
      const delivered = prior.find((event: any) => event.eventType === 'delivered')
      if (delivered && Array.isArray(delivered.recipients) && delivered.recipients.length) recipients = delivered.recipients
      else if (name && address) recipients = [{ name, address, role: 'recipient' }]
      else return fail(isOffer ? 'Say who the offer was delivered to (name and email or phone).' : 'Say who acknowledged the closing statement (name and email or phone).')
      const useChannel = delivered?.channel || channel
      const last = prior[prior.length - 1]
      const now = new Date(Math.max(Date.now(), new Date(last.occurredAt).getTime() + 3))
      const who = await actorName(sudo, actor)
      const reference = `Confirmed by ${who} on ${now.toISOString()}`
      const base = { brokerageId, documentId, dealId: document.deal.id, offerId, sha, recipients, channel: useChannel, actor, reference, keyBase: key }
      if (step === 'delivered') {
        await addEvent(sudo, { ...base, eventType: 'delivered', occurredAt: now })
        await addEvent(sudo, { ...base, eventType: 'received', occurredAt: new Date(now.getTime() + 1) })
        await sudo.query.DealDocument.updateOne({ where: { id: documentId }, data: { sentAt: now.toISOString() }, query: 'id' })
      } else {
        await addEvent(sudo, { ...base, eventType: step, occurredAt: now, acknowledged: step === 'acknowledged' })
      }
      const result = { ok: true, message: step === 'delivered' ? 'Delivery recorded.' : step === 'presented' ? 'Presentation to the seller recorded.' : 'Acknowledgement recorded.', itemId: documentId }
      return { result, event: { eventType: `document_evidence.${step}`, brokerageId, aggregateType: 'dealDocument', aggregateId: documentId, actorId: actor, action: step, before: last || null, after: { ...result, documentSha256: sha, providerReference: reference } } }
    },
  })
}
