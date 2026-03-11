# TRH CRM — Chunk 01 Scripts

## Prerequisites
- Twenty CRM running locally (`docker compose up`)
- Node.js 18+ (for native `fetch`)
- API key set in `.env` (already configured)

## Execution Order

Run these from the `scripts/` directory:

```bash
cd /path/to/trh-crm-cowork-v3/scripts

# Step 1: Create all custom fields, objects, relations, and pipeline stages
node chunk-01-setup.mjs

# Step 2: Seed the 29 products from HubSpot catalog
node seed-products.mjs

# Step 3: Verify everything is set up correctly
node verify-setup.mjs
```

## What Each Script Does

### `chunk-01-setup.mjs`
1. **Discovers** existing objects via Twenty's Metadata GraphQL API
2. **Creates 8 custom fields** on Person (lifecycle stage, ICP fit, lead score, etc.)
3. **Creates 19 custom fields** on Company (query IDs, subscriptions, MRR/ARR, etc.)
4. **Creates 14 custom fields** on Opportunity (MRR/ARR, trial dates, AI summary, etc.)
5. **Creates 3 custom objects**: Ticket (13 fields), Contact Attribution (11 fields), Product (5 fields)
6. **Creates relations**: Ticket→Person, Ticket→Company, Attribution→Person
7. **Configures 9 pipeline stages** on Opportunity

### `seed-products.mjs`
Seeds all 29 products from the HubSpot catalog with exact names and prices via the REST API. Idempotent — skips products that already exist.

### `verify-setup.mjs`
Runs all 7 acceptance tests from the Chunk 01 spec (AT-01.1 through AT-01.7).

## Troubleshooting

**"Failed to connect to Twenty metadata API"**
- Check Twenty is running: `docker compose ps`
- Check health: `curl http://localhost:3000/healthz`
- Verify TWENTY_URL in `.env`

**"GraphQL: field already exists"**
- This is fine — the script skips existing fields. Run it again safely.

**CURRENCY field format errors**
- Twenty may expect `{amountMicros, currencyCode}` or plain numbers depending on version
- The seed script tries both formats automatically

**Pipeline stages didn't update**
- Set them manually: Settings > Data Model > Opportunity > Stage field > edit options
- Or check the metadata API mutation format for your Twenty version
