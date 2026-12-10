# Agent rules

NEVER build outbox/texting/email notification machinery or cron/worker services. External events = Openfront Commerce webhooks (features/webhooks) only.

## What this is
A brokerage's day: a buyer asks about a home or requests a showing, an agent confirms it, takes a holding deposit, works a deal through offer, contract, inspection, financing and closing, and the commission is recorded. Real estate has one tenant per brokerage (`Brokerage`); every operational record belongs to one.

## Where things live
- Models: `features/keystone/models/*.ts` (registry `index.ts`), list-by-list map in `docs/schema-map.md`. Access rules: `features/keystone/access.ts`.
- Business commands (GraphQL mutations that enforce the rules): `features/keystone/mutations/*.ts`, registered in `mutations/index.ts` (schema text and resolvers). Showing confirm, offer and deal stage changes, buyer agreements, commission ledger, payments each have their own file.
- Evidence the law asks for before a step: `features/keystone/lib/authorityEvidence.ts` (agent license, signed buyer agreement, listing agreement). Confirming a showing or submitting an offer fails with "Step needed: ..." until it is on file.
- Staff screens: `features/platform/<area>/{screens,actions,components}` (leads, showings, pipeline, operations, payments, people, reports, store-settings). Routes are thin wrappers under `app/dashboard`.
- Customer site: `features/storefront/screens`, routes under `app/(storefront)`.
- Payments: adapters in `features/integrations/payment` (`stripe.ts`, `manual.ts`); webhooks at `app/api/payment-webhooks`. Money is integer minor units.
- Roles: `Role` flags (`canManageListings/Leads/Showings/Deals/People/Roles`, `canViewReports`). Agents see only records assigned to them; people managers see the brokerage.

## Add a feature the way the existing ones are built
1. Model: add or edit a list in `features/keystone/models`, register it, add its migration (`npm run migrate:gen` against a scratch database, never a live one).
2. Rule: put the state change in a command in `features/keystone/mutations` (idempotency key, `OperatorCommandResult`), register it in `mutations/index.ts`.
3. Screen: a server action in `features/platform/<area>/actions` calling the command, a screen and form in the same folder, a link in `features/platform/lib/navigation.ts` with its `requires` flag.
4. A thrown `Error` in a command is hidden by Keystone as "Unexpected error". Return `{ ok: false, message }` for anything staff should read.

## Run and migrate
`npm run dev` (builds the schema, applies migrations, starts Next). `npm run build` does not migrate; `npm run migrate` applies checked-in migrations. Env: `DATABASE_URL`, `SESSION_SECRET`; Stripe keys are set in the dashboard under Payment providers.
