import crypto from 'node:crypto'
import { Readable } from 'node:stream'
// @ts-ignore graphql-upload ships CommonJS without types for this path
import Upload from 'graphql-upload/Upload.js'
import type { Context } from '.keystone/types'

import { boundedIdempotencyKey, boundedReason, CommandInputError, isSha256, ListingAuthorityDeniedError, requirePractitionerLicense } from '../lib/authorityEvidence'
import { normalizeDomainJson } from '../lib/domainEvents'
import { evidenceActorId, evidenceBrokerageId, runControlledEvidenceCommand } from './controlledEvidenceCommand'

function clean(value: unknown) { return String(value || '').trim() }
function timestamp(value: unknown, label: string) {
  const date = new Date(clean(value))
  if (!Number.isFinite(date.getTime())) throw new CommandInputError(`${label} must be a valid timestamp.`)
  return date.toISOString()
}
function effectiveRange(fromValue: unknown, throughValue: unknown) {
  const effectiveFrom = timestamp(fromValue, 'Effective from')
  const effectiveThrough = timestamp(throughValue, 'Effective through')
  if (new Date(effectiveFrom) >= new Date(effectiveThrough)) throw new CommandInputError('Effective through must be after effective from.')
  return { effectiveFrom, effectiveThrough }
}
/** Hands stored bytes back to Keystone's file field as a fresh upload stream. */
export function pdfUpload(bytes: Buffer, filename: string) {
  const safe = filename.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-120) || 'agreement.pdf'
  // The Upload scalar checks `instanceof Upload` from this same module.
  const upload = new Upload()
  upload.resolve({ filename: safe, mimetype: 'application/pdf', encoding: '7bit', createReadStream: () => Readable.from([bytes]) })
  return upload
}
type Args = [unknown, { data: any }, Context]
/** Validation failures come back as a message the form can show; Keystone would mask a thrown Error. */
function userFacing(run: (...args: Args) => Promise<any>) {
  return async (...args: Args) => {
    try { return await run(...args) } catch (error) {
      if (error instanceof CommandInputError || error instanceof ListingAuthorityDeniedError) return { ok: false, message: error.message, itemId: null, replayed: false }
      throw error
    }
  }
}
function suffix(key: string) { return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12).toUpperCase() }

export const recordPractitionerLicenseAuthorityCommand = userFacing(recordPractitionerLicenseAuthority)
async function recordPractitionerLicenseAuthority(_root: unknown, { data }: { data: any }, context: Context) {
  const practitionerId = clean(data.practitionerId), licenseNumber = clean(data.licenseNumber), licenseType = clean(data.licenseType), jurisdictionCode = clean(data.jurisdictionCode).toUpperCase(), status = clean(data.status), verificationSource = clean(data.verificationSource), restrictions = clean(data.restrictions), reason = boundedReason(data.reason), key = boundedIdempotencyKey(data.idempotencyKey)
  const range = effectiveRange(data.effectiveFrom, data.effectiveThrough)
  const verifiedAt = timestamp(data.verifiedAt, 'Verified at')
  if (new Date(verifiedAt) > new Date()) throw new CommandInputError('License verification time cannot be in the future.')
  if (!practitionerId || !licenseNumber || licenseNumber.length > 120 || !['broker', 'associate_broker', 'sales_agent'].includes(licenseType) || !/^[A-Z]{2}(?:-[A-Z0-9-]{1,20})?$/.test(jurisdictionCode) || !['verified_active', 'restricted', 'inactive', 'expired', 'suspended', 'revoked'].includes(status) || !verificationSource || verificationSource.length > 500 || restrictions.length > 5000) throw new CommandInputError('Valid bounded practitioner-license evidence is required.')
  const brokerageId = evidenceBrokerageId(context) || ''
  const request = { practitionerId, licenseNumber, licenseType, jurisdictionCode, status, ...range, verifiedAt, verificationSource, restrictions, reason }
  return runControlledEvidenceCommand(context, {
    eventKey: `command:license:${practitionerId}:${jurisdictionCode}:${key}`, lockKey: `authority:license:${practitionerId}:${jurisdictionCode}`, permission: 'canManagePeople', managerRequired: true, request,
    execute: async scoped => {
      const sudo = scoped.sudo() as any
      const [practitioner, prior] = await Promise.all([
        sudo.query.User.findOne({ where: { id: practitionerId }, query: 'id brokerageMemberships(where: { status: { equals: active } }) { brokerage { id status } }' }),
        sudo.query.PractitionerLicenseAuthority.findMany({ where: { brokerage: { id: { equals: brokerageId } }, practitioner: { id: { equals: practitionerId } }, jurisdictionCode: { equals: jurisdictionCode } }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }], take: 1, query: 'id' }),
      ])
      if (!(practitioner?.brokerageMemberships || []).some((membership: any) => membership.brokerage?.id === brokerageId && membership.brokerage?.status === 'active')) return { result: { ok: false, message: 'Practitioner is not an active brokerage member.', itemId: null }, event: null as never }
      const item = await sudo.query.PractitionerLicenseAuthority.createOne({ data: { brokerage: { connect: { id: brokerageId } }, practitioner: { connect: { id: practitionerId } }, licenseNumber, licenseType, jurisdictionCode, status, ...range, verifiedAt, verificationSource, restrictions, ...(prior[0]?.id ? { supersedes: { connect: { id: prior[0].id } } } : {}), reason, verifiedBy: { connect: { id: evidenceActorId(scoped)! } } }, query: 'id' })
      const result = { ok: true, message: 'Practitioner license authority evidence appended.', itemId: item.id }
      return { result, event: { eventType: 'authority.practitioner_license_recorded', brokerageId, aggregateType: 'practitionerLicenseAuthority', aggregateId: item.id, actorId: evidenceActorId(scoped), action: 'record', before: prior[0] || null, after: { ...result, practitionerId, jurisdictionCode, status } } }
    },
  })
}

export const recordListingEngagementAuthorityCommand = userFacing(recordListingEngagementAuthority)
async function recordListingEngagementAuthority(_root: unknown, { data }: { data: any }, context: Context) {
  const propertyId = clean(data.propertyId), practitionerId = clean(data.practitionerId), status = clean(data.status), jurisdictionCode = clean(data.jurisdictionCode).toUpperCase(), signatoryCapacity = clean(data.signatoryCapacity), documentSha256 = clean(data.documentSha256).toLowerCase(), providerReference = clean(data.providerReference), reason = boundedReason(data.reason), key = boundedIdempotencyKey(data.idempotencyKey)
  const range = effectiveRange(data.effectiveFrom, data.effectiveThrough)
  if (!propertyId || !practitionerId || !['executed', 'revoked', 'expired'].includes(status) || !jurisdictionCode || !signatoryCapacity || signatoryCapacity.length > 500 || !isSha256(documentSha256) || providerReference.length > 500) throw new CommandInputError('Valid listing-engagement authority evidence is required.')
  const brokerageId = evidenceBrokerageId(context) || ''
  const sellerPartySummary = normalizeDomainJson(data.sellerPartySummary || null)
  const request = { propertyId, practitionerId, status, jurisdictionCode, ...range, exclusive: Boolean(data.exclusive), marketingAuthorized: Boolean(data.marketingAuthorized), showingAuthorized: Boolean(data.showingAuthorized), sellerPartySummary, signatoryCapacity, documentSha256, providerReference, reason }
  return runControlledEvidenceCommand(context, {
    eventKey: `command:listing-engagement:${propertyId}:${key}`, lockKey: `authority:listing:${propertyId}`, permission: 'canManageListings', managerRequired: true, request,
    execute: async scoped => {
      const sudo = scoped.sudo() as any
      const [property, prior] = await Promise.all([
        sudo.query.Property.findOne({ where: { id: propertyId }, query: 'id state brokerage { id } assignedAgent { id }' }),
        sudo.query.ListingEngagementAuthority.findMany({ where: { brokerage: { id: { equals: brokerageId } }, property: { id: { equals: propertyId } } }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }], take: 1, query: 'id' }),
      ])
      if (!property || property.brokerage?.id !== brokerageId || property.assignedAgent?.id !== practitionerId || property.state.toUpperCase() !== jurisdictionCode) return { result: { ok: false, message: 'Property, practitioner, and jurisdiction authority do not align.', itemId: null }, event: null as never }
      if (status === 'executed') await requirePractitionerLicense(scoped, { brokerageId, practitionerId, jurisdictionCode })
      const item = await sudo.query.ListingEngagementAuthority.createOne({ data: { brokerage: { connect: { id: brokerageId } }, authorityNumber: `LE-${suffix(key)}`, property: { connect: { id: propertyId } }, assignedPractitioner: { connect: { id: practitionerId } }, status, jurisdictionCode, ...range, exclusive: request.exclusive, marketingAuthorized: request.marketingAuthorized, showingAuthorized: request.showingAuthorized, sellerPartySummary: request.sellerPartySummary, signatoryCapacity, documentSha256, documentProviderReference: providerReference, ...(prior[0]?.id ? { supersedes: { connect: { id: prior[0].id } } } : {}), reason, recordedBy: { connect: { id: evidenceActorId(scoped)! } }, recordedAt: new Date().toISOString() }, query: 'id' })
      const result = { ok: true, message: 'Listing engagement authority evidence appended.', itemId: item.id }
      return { result, event: { eventType: 'authority.listing_engagement_recorded', brokerageId, aggregateType: 'listingEngagementAuthority', aggregateId: item.id, actorId: evidenceActorId(scoped), action: 'record', before: prior[0] || null, after: { ...result, propertyId, status } } }
    },
  })
}

export const recordListingPublicationAuthorityCommand = userFacing(recordListingPublicationAuthority)
async function recordListingPublicationAuthority(_root: unknown, { data }: { data: any }, context: Context) {
  const propertyId = clean(data.propertyId), engagementId = clean(data.engagementId), destination = clean(data.destination), status = clean(data.status), authorityBasis = clean(data.authorityBasis), localRuleReference = clean(data.localRuleReference), dataUseGrantReference = clean(data.dataUseGrantReference), reason = boundedReason(data.reason), key = boundedIdempotencyKey(data.idempotencyKey)
  const range = effectiveRange(data.effectiveFrom, data.effectiveThrough)
  if (!propertyId || !engagementId || !['public_site', 'mls', 'idx', 'syndication'].includes(destination) || !['authorized', 'revoked', 'expired'].includes(status) || !authorityBasis || authorityBasis.length > 1000 || localRuleReference.length > 500 || dataUseGrantReference.length > 500) throw new CommandInputError('Valid publication-authority evidence is required.')
  const brokerageId = evidenceBrokerageId(context) || ''
  const request = { propertyId, engagementId, destination, status, ...range, authorityBasis, localRuleReference, dataUseGrantReference, reason }
  return runControlledEvidenceCommand(context, {
    eventKey: `command:listing-publication:${propertyId}:${destination}:${key}`, lockKey: `authority:listing:${propertyId}`, permission: 'canManageListings', managerRequired: true, request,
    execute: async scoped => {
      const sudo = scoped.sudo() as any
      const [property, engagement, prior] = await Promise.all([
        sudo.query.Property.findOne({ where: { id: propertyId }, query: 'id brokerage { id }' }),
        sudo.query.ListingEngagementAuthority.findOne({ where: { id: engagementId }, query: 'id status effectiveFrom effectiveThrough marketingAuthorized brokerage { id } property { id }' }),
        sudo.query.ListingPublicationAuthority.findMany({ where: { brokerage: { id: { equals: brokerageId } }, property: { id: { equals: propertyId } }, destination: { equals: destination } }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }], take: 1, query: 'id' }),
      ])
      if (!property || property.brokerage?.id !== brokerageId || !engagement || engagement.brokerage?.id !== brokerageId || engagement.property?.id !== propertyId || new Date(range.effectiveFrom) < new Date(engagement.effectiveFrom) || new Date(range.effectiveThrough) > new Date(engagement.effectiveThrough) || (status === 'authorized' && (engagement.status !== 'executed' || !engagement.marketingAuthorized))) return { result: { ok: false, message: 'An aligned executed listing engagement is required.', itemId: null }, event: null as never }
      const item = await sudo.query.ListingPublicationAuthority.createOne({ data: { brokerage: { connect: { id: brokerageId } }, authorityNumber: `PA-${suffix(key)}`, property: { connect: { id: propertyId } }, engagement: { connect: { id: engagementId } }, destination, status, ...range, authorityBasis, localRuleReference, dataUseGrantReference, ...(prior[0]?.id ? { supersedes: { connect: { id: prior[0].id } } } : {}), reason, recordedBy: { connect: { id: evidenceActorId(scoped)! } }, recordedAt: new Date().toISOString() }, query: 'id' })
      const result = { ok: true, message: 'Listing publication authority evidence appended.', itemId: item.id }
      return { result, event: { eventType: 'authority.listing_publication_recorded', brokerageId, aggregateType: 'listingPublicationAuthority', aggregateId: item.id, actorId: evidenceActorId(scoped), action: 'record', before: prior[0] || null, after: { ...result, propertyId, destination, status } } }
    },
  })
}

export const recordRepresentationAuthorityCommand = userFacing(recordRepresentationAuthority)
async function recordRepresentationAuthority(_root: unknown, { data }: { data: any }, context: Context) {
  // What the law asks of a buyer agreement: the parties, the compensation, the term and the scope.
  // Everything else has a sensible default; a signed PDF may be attached instead of a checksum.
  const leadId = clean(data.leadId), propertyId = clean(data.propertyId), dealId = clean(data.dealId), practitionerId = clean(data.practitionerId), side = clean(data.side)
  const relationshipType = clean(data.relationshipType) || 'exclusive_agency', status = clean(data.status) || 'executed'
  const scopeSummary = clean(data.scopeSummary), compensationSummary = clean(data.compensationSummary), disclosureVersion = clean(data.disclosureVersion)
  const reason = clean(data.reason) || 'Buyer agreement recorded.', key = boundedIdempotencyKey(data.idempotencyKey)
  if (reason.length > 5000) throw new CommandInputError('Keep the note under 5,000 characters.')
  const range = effectiveRange(data.effectiveFrom, data.effectiveThrough)
  const consentRecordedAt = clean(data.consentRecordedAt) ? timestamp(data.consentRecordedAt, 'Signed on') : range.effectiveFrom
  if (!leadId || !practitionerId) throw new CommandInputError('Choose the client and the agent.')
  if (!['buyer', 'seller'].includes(side) || !['exclusive_agency', 'nonexclusive_agency', 'transaction_brokerage', 'customer_assistance'].includes(relationshipType) || !['executed', 'terminated', 'expired'].includes(status)) throw new CommandInputError('Choose a valid side, relationship and status.')
  if (!scopeSummary || scopeSummary.length > 5000) throw new CommandInputError('Say which homes or area the agreement covers.')
  if (side === 'buyer' && (!compensationSummary || compensationSummary.length > 5000)) throw new CommandInputError('Write down the compensation the client agreed to.')
  if (disclosureVersion.length > 300) throw new CommandInputError('Keep the form version under 300 characters.')
  const upload = data.signedAgreement ? await data.signedAgreement : null
  let fileBytes: Buffer | null = null
  if (upload) {
    if (!/\.pdf$/i.test(String(upload.filename || '')) && upload.mimetype !== 'application/pdf') throw new CommandInputError('Upload the signed agreement as a PDF.')
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of upload.createReadStream()) {
      size += chunk.length
      if (size > 10_000_000) throw new CommandInputError('The signed agreement must be under 10 MB.')
      chunks.push(Buffer.from(chunk))
    }
    fileBytes = Buffer.concat(chunks)
    if (!fileBytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new CommandInputError('That file is not a PDF.')
  }
  const brokerageId0 = evidenceBrokerageId(context) || ''
  const [property0, settings0] = await Promise.all([
    propertyId ? (context.sudo() as any).query.Property.findOne({ where: { id: propertyId }, query: 'id state' }) : null,
    (context.sudo() as any).query.BrokerageSettings.findMany({ where: { brokerage: { id: { equals: brokerageId0 } } }, take: 1, query: 'state' }),
  ])
  const jurisdictionCode = (clean(data.jurisdictionCode) || property0?.state || settings0?.[0]?.state || '').toUpperCase()
  if (!jurisdictionCode) throw new CommandInputError('Choose the state the agreement is under.')
  const documentSha256 = fileBytes
    ? crypto.createHash('sha256').update(fileBytes).digest('hex')
    : clean(data.documentSha256).toLowerCase() || crypto.createHash('sha256').update(JSON.stringify({ leadId, practitionerId, side, relationshipType, jurisdictionCode, scopeSummary, compensationSummary, ...range })).digest('hex')
  if (!isSha256(documentSha256)) throw new CommandInputError('The agreement checksum must be a SHA-256 value.')
  const brokerageId = evidenceBrokerageId(context) || ''
  const request = { leadId, propertyId, dealId, practitionerId, side, relationshipType, jurisdictionCode, status, ...range, scopeSummary, compensationSummary, documentSha256, disclosureVersion, consentRecordedAt, reason, signedFile: Boolean(fileBytes) }
  return runControlledEvidenceCommand(context, {
    eventKey: `command:representation:${leadId}:${key}`, lockKey: `authority:representation:${leadId}`, permission: 'canManageDeals', managerRequired: true, request,
    execute: async scoped => {
      const sudo = scoped.sudo() as any
      const [lead, property, deal, prior] = await Promise.all([
        sudo.query.Lead.findOne({ where: { id: leadId }, query: 'id brokerage { id }' }),
        propertyId ? sudo.query.Property.findOne({ where: { id: propertyId }, query: 'id state brokerage { id }' }) : null,
        dealId ? sudo.query.Deal.findOne({ where: { id: dealId }, query: 'id transactionType brokerage { id } lead { id } property { id }' }) : null,
        sudo.query.RepresentationAuthority.findMany({ where: { brokerage: { id: { equals: brokerageId } }, lead: { id: { equals: leadId } }, practitioner: { id: { equals: practitionerId } }, side: { equals: side } }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }], take: 1, query: 'id' }),
      ])
      if (!lead || lead.brokerage?.id !== brokerageId || (propertyId && (!property || property.brokerage?.id !== brokerageId || property.state.toUpperCase() !== jurisdictionCode)) || (dealId && (!deal || deal.brokerage?.id !== brokerageId || deal.lead?.id !== leadId || (propertyId && deal.property?.id !== propertyId)))) return { result: { ok: false, message: 'Representation parties and scope do not align within the brokerage.', itemId: null }, event: null as never }
      if (status === 'executed') {
        // Keystone hides a thrown message as "Unexpected error", so say plainly which step is missing.
        try { await requirePractitionerLicense(scoped, { brokerageId, practitionerId, jurisdictionCode }) }
        catch (error) { return { result: { ok: false, message: error instanceof Error ? error.message : 'This agent needs a current license on file.', itemId: null }, event: null as never } }
      }
      const item = await sudo.query.RepresentationAuthority.createOne({ data: { brokerage: { connect: { id: brokerageId } }, authorityNumber: `RA-${suffix(key)}`, lead: { connect: { id: leadId } }, ...(propertyId ? { property: { connect: { id: propertyId } } } : {}), ...(dealId ? { deal: { connect: { id: dealId } } } : {}), practitioner: { connect: { id: practitionerId } }, side, relationshipType, jurisdictionCode, status, ...range, scopeSummary, compensationSummary, documentSha256, disclosureVersion, ...(fileBytes ? { signedAgreement: { upload: pdfUpload(fileBytes, String(upload.filename || 'agreement.pdf')) } } : {}), consentRecordedAt, ...(prior[0]?.id ? { supersedes: { connect: { id: prior[0].id } } } : {}), reason, recordedBy: { connect: { id: evidenceActorId(scoped)! } }, recordedAt: new Date().toISOString() }, query: 'id' })
      const result = { ok: true, message: 'Buyer agreement saved.', itemId: item.id }
      return { result, event: { eventType: 'authority.representation_recorded', brokerageId, aggregateType: 'representationAuthority', aggregateId: item.id, actorId: evidenceActorId(scoped), action: 'record', before: prior[0] || null, after: { ...result, leadId, side, status } } }
    },
  })
}
