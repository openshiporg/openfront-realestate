import assert from 'node:assert/strict'
import test from 'node:test'

import { recordPractitionerLicenseAuthorityCommand, recordRepresentationAuthorityCommand } from './authorityCommands'

const context = {} as any
const call = (fn: any, data: any) => fn(null, { data }, context)

test('bad input comes back as a message, not a thrown error', async () => {
  const noReason = await call(recordPractitionerLicenseAuthorityCommand, { idempotencyKey: 'k' })
  assert.equal(noReason.ok, false)
  assert.match(noReason.message, /reason/i)
  const noDates = await call(recordPractitionerLicenseAuthorityCommand, { reason: 'r', idempotencyKey: 'k' })
  assert.deepEqual([noDates.ok, noDates.message], [false, 'Effective from must be a valid timestamp.'])
  const noClient = await call(recordRepresentationAuthorityCommand, { effectiveFrom: '2026-01-01', effectiveThrough: '2027-01-01', idempotencyKey: 'k' })
  assert.deepEqual([noClient.ok, noClient.message], [false, 'Choose the client and the agent.'])
})
