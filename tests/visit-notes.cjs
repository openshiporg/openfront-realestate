// Pass a trusted candidate root. No server, database or provider calls.
const assert = require('node:assert/strict')
const ts = require(process.env.TYPESCRIPT || 'typescript')
const path = require('node:path')
const fs = require('node:fs')
const bindings = { 'node:crypto': require('node:crypto') }
class Clock extends Date {
  static now() { return Date.parse('2030-01-01T12:00:00Z') }
  constructor(...args) { super(...(args.length ? args : [Clock.now()])) }
}
function load(file) {
  const source = fs.readFileSync(path.join(process.argv[2], 'features', file + '.ts'), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true
  } }).outputText
  const exports = {}
  Function('exports', 'require', 'Date', js)(exports, id => {
    assert.ok(Object.hasOwn(bindings, id), 'unplanned dependency ' + id)
    return bindings[id]
  }, Clock)
  return exports
}
const events = load('keystone/lib/domainEvents')
const locks = [], writes = []
let tx
function observe(label) {
  return async ctx => { assert.equal(ctx, tx); locks.push(label) }
}
Object.assign(bindings, {
  '../../lib/date-time': load('lib/date-time'),
  './leadCapture': load('keystone/mutations/leadCapture'),
  './showingJourney': {},
  '../lib/authorityEvidence': { requireListingAuthority: observe('authority') },
  '../lib/commandContext': { lockBrokerageCommand: observe('brokerage') },
  '../lib/propertyLock': { lockPropertyForDecision: observe('property') },
  '../lib/domainEvents': { ...events, enqueueDomainEvent: async (ctx, event) => {
    assert.equal(ctx, tx)
    writes.push(event)
  } }
})
const { requestPropertyShowing } = load('keystone/mutations/requestPropertyShowing')
const { classifyShowingRequestResult } = load('storefront/lib/data/showingRequestResult')
const classify = result => classifyShowingRequestResult({success: true, data: {requestPropertyShowing: result}})
const data = {
  name: 'Fixture', email: 'fixture@example.invalid', propertyId: 'home', brokerageSlug: 'office',
  requestedStart: '2030-01-08T18:00:00.000Z', showingType: 'virtual',
  idempotencyKey: '00000000-0000-4000-8000-000000000001'
}
const brokerage = { id: 'office' }
// ShowingJourney's v1 JSON for the original visit, independent of the next submission.
const original = Object.freeze({
  version: 1, capturedAt: '2029-12-31T12:00:00.000Z',
  leadId: 'lead', assignedAgentId: null, scheduledStart: '2030-01-08T18:00:00.000Z',
  scheduledEnd: '2030-01-08T19:00:00.000Z', showingType: 'virtual', notes: '',
  propertyId: 'home', listingTitle: '', listingSlug: '', addressLine1: '', city: '',
  state: 'CA', listingType: '', price: null, propertyUpdatedAt: null,
})
const noted = Object.freeze({...original, notes: 'Use the side entrance.'})
async function run({guest = false, types = ['in_person'], foreign = false, prior,
                    snapshot, input = data} = {}) {
  locks.length = writes.length = 0
  tx = {
    session: guest ? undefined : {itemId: 'buyer'},
    sudo() { return this },
    prisma: { $executeRawUnsafe: async sql => {
      assert.match(sql, /pg_advisory_xact_lock/)
      locks.push('lead')
    } },
    query: {
      User: { findOne: async () => ({activeBrokerage: foreign ? {id:'elsewhere'} : brokerage}) },
      CommandReceipt: { findOne: async ({where}) => {
        if (prior) assert.equal(where.eventKey, prior.eventKey)
        return prior
      } },
      Property: { findMany: async () => [{id:'home', state:'CA', status:'active', brokerage}] },
      BrokerageSettings: { findMany: async () => [] },
      LeadRoutingRule: { findMany: async () => [] },
      Lead: { findMany: async () => [{id:'lead'}] },
      Showing: { findMany: async ({where, take, query}) => {
        if (where.AND) return []
        assert.equal(where.property.id.equals, 'home')
        assert.equal(where.lead.id.equals, 'lead')
        assert.equal(where.scheduledStart.equals, data.requestedStart)
        assert.deepEqual(where.customer, guest ? null : {id:{equals:'buyer'}})
        assert.equal(query, guest ? 'id' : 'id showingType requestSnapshot')
        assert.equal(take, guest ? 1 : 2)
        return types.slice(0, take).map((type, i) => ({
          id:'visit' + i, ...(query.includes('showingType') ? {showingType:type} : {}),
          ...(!guest && snapshot !== undefined ? {requestSnapshot:snapshot} : {})
        }))
      } }
    }
  }
  const root = {
    sudo() { return this },
    query: { Brokerage: { findMany: async () => [brokerage] } },
    transaction: async fn => fn(tx)
  }
  return requestPropertyShowing(null, {data:input}, root)
}
function refused(result, reason) {
  assert.equal(result.ok, false)
  assert.equal(result.requestReference, undefined)
  assert.equal(result.leadId, null)
  assert.equal(result.showingId, null)
  assert.equal(classify(result).ok, false)
  assert.match(classify(result).message, reason)
  assert.deepEqual(writes, [])
}
async function refuseNotes(snapshot, input = data) {
  refused(await run({types:['virtual'], snapshot, input}), /No notes were changed/)
  assert.deepEqual(locks, ['brokerage','property','authority','lead'])
}
async function check() {
  const conflict = await run()
  assert.equal(conflict.ok, false, 'in-person request was acknowledged as virtual')
  assert.equal(conflict.requestReference, undefined)
  assert.match(classify(conflict).message, /visit type/)
  assert.deepEqual(writes, [])
  assert.deepEqual(locks, ['brokerage','property','authority','lead'])
  for (const types of [['virtual','virtual'], ['open_house'], [null]]) {
    refused(await run({types, snapshot:original}), /visit type/)
  }
  // The old ID/type-only shape is a negative, even when the submitted message is absent.
  await refuseNotes(undefined)
  const {notes: omitted, ...withoutNotes} = original
  for (const snapshot of [null, [], 'invalid', {}, withoutNotes,
      {...original, notes:null}, {...original, notes:0}, {...original, version:2},
      {...original, propertyId:'other'}, {...original, leadId:'other'},
      {...original, scheduledStart:'2030-01-08T19:00:00.000Z'},
      {...original, showingType:'in_person'}]) await refuseNotes(snapshot)

  // No prior key receipt: same type and time, changing only the submitted note.
  await refuseNotes(original, {...data, message:'New note'})
  await refuseNotes(noted, {...data, message:''})
  await refuseNotes(noted, {...data, message:'Use the front entrance.'})

  for (const [snapshot, input] of [
    [original, {...data, message:''}],
    [noted, {...data, message:'  Use the side entrance.  ',
      idempotencyKey:'00000000-0000-4000-8000-000000000002'}],
  ]) {
    const reuse = await run({types:['virtual'], snapshot, input})
    assert.equal(reuse.ok, true)
    assert.equal(classify(reuse).ok, true)
    assert.equal(writes.length, 1)
    const event = writes[0]
    assert.equal(event.eventType, 'showing.request_intent_received')
    assert.equal(event.action, 'request_receipt')
    assert.equal(event.aggregateId, 'visit0')
    assert.equal(event.after.reusedShowing, true)
    assert.equal(event.request.message, snapshot.notes)
    assert.equal(event.request.customerId, 'buyer')
    assert.equal(event.after.requestReference, reuse.requestReference)
    assert.equal(event.eventKey, `public-showing-intent:office:${events.domainPayloadHash(input.idempotencyKey)}`)
    assert.equal(reuse.requestReference, events.domainPayloadHash(event.eventKey))

    // Seed only from this observed enqueue. No new showing lookup on the same key.
    const prior = {brokerage, eventKey:event.eventKey, requestHash:events.domainPayloadHash(event.request)}
    const replay = await run({prior, input})
    assert.equal(classify(replay).ok, true)
    assert.equal(replay.requestReference, reuse.requestReference)
    assert.deepEqual(locks, ['brokerage','property'])
    assert.deepEqual(writes, [])
    refused(await run({prior, input:{...input, message:'Changed after receipt'}}), /different details/)
    assert.deepEqual(locks, ['brokerage','property'])
    refused(await run({prior:{...prior, requestHash:'different'}, input}), /different details/)
    refused(await run({foreign:true, prior, input}), /Sign in/)
    assert.deepEqual(locks, ['brokerage','property'])
  }

  const guest = await run({guest:true})
  assert.equal(guest.ok, true)
  assert.equal(writes.length, 1)
  assert.equal(guest.leadId, null)
  assert.equal(guest.showingId, null)
  const guestEvent = writes[0]
  const guestPrior = {brokerage, eventKey:guestEvent.eventKey, requestHash:events.domainPayloadHash(guestEvent.request)}
  assert.match(classify(guest).message, /change the visit type/)
  assert.deepEqual(await run({guest:true, types:['virtual']}), guest)
  assert.deepEqual(await run({guest:true, types:['virtual'], snapshot:noted, input:{...data, message:'Different'}}), guest)
  assert.deepEqual(await run({guest:true, prior:guestPrior}), guest)
  assert.deepEqual(writes, [])
  refused(await run({guest:true, prior:guestPrior, input:{...data, message:'Changed'}}), /different details/)
  assert.equal(classify(null).uncertain, true)
}
check().catch(error => { console.error(error); process.exitCode = 1 })
