#!/usr/bin/env node
/**
 * TRH CRM — Chunk 01 Verification Script
 *
 * Runs all acceptance tests from Chunk 01 against the Twenty instance.
 *
 * Usage:
 *   cd scripts/
 *   node verify-setup.mjs
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// ─── Load .env ────────────────────────────────────────────────────────────────
const __dirname = dirname(fileURLToPath(import.meta.url));
try {
  const envFile = readFileSync(resolve(__dirname, '.env'), 'utf8');
  for (const line of envFile.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) process.env[key] = val;
    }
  }
} catch {}

const TWENTY_URL = process.env.TWENTY_URL || 'http://localhost:3000';
const TWENTY_API_KEY = process.env.TWENTY_API_KEY;
const METADATA_URL = `${TWENTY_URL}/metadata`;
const REST_URL = `${TWENTY_URL}/rest/core`;

if (!TWENTY_API_KEY) {
  console.error('❌ TWENTY_API_KEY not set.');
  process.exit(1);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
async function gql(query) {
  const res = await fetch(METADATA_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TWENTY_API_KEY}`,
    },
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message);
  return json.data;
}

async function restGet(path) {
  const res = await fetch(`${REST_URL}${path}`, {
    headers: { 'Authorization': `Bearer ${TWENTY_API_KEY}` },
  });
  return { status: res.status, data: await res.json() };
}

async function restPost(path, body) {
  const res = await fetch(`${REST_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TWENTY_API_KEY}`,
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

let passed = 0;
let failed = 0;

function pass(testId, msg) {
  passed++;
  console.log(`  ✅ ${testId}: ${msg}`);
}

function fail(testId, msg) {
  failed++;
  console.error(`  ❌ ${testId}: ${msg}`);
}

// ─── Acceptance Tests ─────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  TRH CRM — Chunk 01 Verification                       ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');

  // Discover all objects
  const data = await gql(`{
    objects(paging: { first: 100 }) {
      edges {
        node {
          id
          nameSingular
          namePlural
          labelSingular
          isCustom
          fields(paging: { first: 300 }) {
            edges {
              node {
                name
                label
                type
                options
              }
            }
          }
        }
      }
    }
  }`);

  const objects = {};
  for (const edge of data.objects.edges) {
    const obj = edge.node;
    objects[obj.nameSingular] = {
      id: obj.id,
      label: obj.labelSingular,
      isCustom: obj.isCustom,
      fields: Object.fromEntries(
        obj.fields.edges.map(e => [e.node.name, e.node])
      ),
    };
  }

  // ── AT-01.1: Person custom fields visible ──
  console.log('── AT-01.1: Person custom fields ──');
  const personFields = ['lifecycleStage', 'leadSource', 'stripeCustomerId', 'icpFit', 'icpConfidence', 'icpReasoning', 'leadScore', 'buyerPersona'];
  const person = objects['person'];
  if (!person) {
    fail('AT-01.1', 'Person object not found!');
  } else {
    let allFound = true;
    for (const f of personFields) {
      if (person.fields[f]) {
        pass('AT-01.1', `person.${f} (${person.fields[f].type})`);
      } else {
        fail('AT-01.1', `person.${f} — MISSING`);
        allFound = false;
      }
    }
  }

  // ── AT-01.2: Company custom fields visible ──
  console.log('');
  console.log('── AT-01.2: Company custom fields ──');
  const companyFields = ['queryId', 'rhSubscription', 'mrr', 'arr', 'healthScore', 'churnRisk',
    'biGeniusQueryId', 'biGeniusSubscription', 'rhVersion', 'biGeniusVersion',
    'applicationUrl', 'biGeniusUrl', 'paymentTerm', 'renewalDate',
    'contentAdminSeats', 'platformAdminSeats', 'installAttemptedAt', 'installStartedAt', 'installCompletedAt'];
  const company = objects['company'];
  if (!company) {
    fail('AT-01.2', 'Company object not found!');
  } else {
    for (const f of companyFields) {
      if (company.fields[f]) {
        pass('AT-01.2', `company.${f} (${company.fields[f].type})`);
      } else {
        fail('AT-01.2', `company.${f} — MISSING`);
      }
    }
  }

  // ── AT-01.3: Opportunity custom fields visible ──
  console.log('');
  console.log('── AT-01.3: Opportunity custom fields ──');
  const oppFields = ['mrr', 'arr', 'primaryInterest', 'trialStart', 'trialEnd', 'trialExtensionEnd',
    'leadSource', 'closedReason', 'closedReasonCategory', 'dormantStatus',
    'churnRisk', 'churnRiskReason', 'aiSummary', 'aiSummaryGeneratedAt'];
  const opp = objects['opportunity'];
  if (!opp) {
    fail('AT-01.3', 'Opportunity object not found!');
  } else {
    for (const f of oppFields) {
      if (opp.fields[f]) {
        pass('AT-01.3', `opportunity.${f} (${opp.fields[f].type})`);
      } else {
        fail('AT-01.3', `opportunity.${f} — MISSING`);
      }
    }
  }

  // ── AT-01.4: Ticket object exists with fields ──
  console.log('');
  console.log('── AT-01.4: Ticket object ──');
  const ticket = objects['ticket'];
  if (!ticket) {
    fail('AT-01.4', 'Ticket object does not exist!');
  } else {
    pass('AT-01.4', 'Ticket object exists');
    const ticketFields = ['subject', 'priority', 'stage', 'sentiment',
      'slaFirstResponseDeadline', 'slaCloseDeadline', 'slaFirstResponseStatus', 'slaCloseStatus'];
    for (const f of ticketFields) {
      if (ticket.fields[f]) {
        pass('AT-01.4', `ticket.${f}`);
      } else {
        fail('AT-01.4', `ticket.${f} — MISSING`);
      }
    }
  }

  // ── AT-01.5: Contact Attribution via API ──
  console.log('');
  console.log('── AT-01.5: Contact Attribution object ──');
  const attr = objects['contactAttribution'];
  if (!attr) {
    fail('AT-01.5', 'ContactAttribution object does not exist!');
  } else {
    pass('AT-01.5', 'ContactAttribution object exists');
    // Try creating a test record
    try {
      const result = await restPost('/contactAttributions', {
        touchpointType: 'FIRST_TOUCH',
        source: 'google',
        medium: 'cpc',
        campaign: 'verification-test',
      });
      if (result.status === 201 || result.status === 200) {
        pass('AT-01.5', `Created test attribution record (status ${result.status})`);
      } else {
        fail('AT-01.5', `Unexpected status ${result.status}: ${JSON.stringify(result.data).slice(0, 200)}`);
      }
    } catch (err) {
      fail('AT-01.5', `REST POST failed: ${err.message}`);
    }
  }

  // ── AT-01.6: Products seeded ──
  console.log('');
  console.log('── AT-01.6: Products ──');
  const productObj = objects['product'];
  if (!productObj) {
    fail('AT-01.6', 'Product object does not exist!');
  } else {
    pass('AT-01.6', 'Product object exists');
    try {
      const result = await restGet('/products?limit=50');
      const products = result.data?.data?.products || result.data?.products || result.data?.data || [];
      const count = Array.isArray(products) ? products.length : 0;
      if (count === 29) {
        pass('AT-01.6', `Product count: ${count} ✓`);
      } else if (count > 0) {
        fail('AT-01.6', `Product count: ${count} (expected 29) — run seed-products.mjs`);
      } else {
        fail('AT-01.6', `No products found — run seed-products.mjs`);
      }
    } catch (err) {
      fail('AT-01.6', `Could not query products: ${err.message}`);
    }
  }

  // ── AT-01.7: Pipeline stages ──
  console.log('');
  console.log('── AT-01.7: Pipeline stages ──');
  if (!opp) {
    fail('AT-01.7', 'Opportunity object not found');
  } else {
    const stageField = opp.fields['stage'];
    if (!stageField) {
      fail('AT-01.7', 'Stage field not found on Opportunity');
    } else {
      const options = stageField.options;
      if (!options || !Array.isArray(options)) {
        fail('AT-01.7', 'Stage field has no options — may need to parse differently');
        console.log('    Raw options:', JSON.stringify(stageField.options));
      } else {
        const expectedStages = [
          'INTERESTED', 'ATTEMPTED_CONTACT', 'CONNECTED', 'DISCOVERY_MEETING',
          'VERBAL_GO_FORWARD', 'TRIAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST'
        ];
        const actualValues = options.map(o => o.value);
        let allMatch = true;
        for (const expected of expectedStages) {
          if (actualValues.includes(expected)) {
            pass('AT-01.7', `Stage: ${expected}`);
          } else {
            fail('AT-01.7', `Stage "${expected}" not found in options`);
            allMatch = false;
          }
        }
        if (allMatch) {
          pass('AT-01.7', `All ${expectedStages.length} pipeline stages present and correct`);
        }
      }
    }
  }

  // ── Summary ──
  console.log('');
  console.log('═══════════════════════════════════════════════════');
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log('═══════════════════════════════════════════════════');
  console.log('');

  if (failed > 0) {
    console.log('⚠️  Some tests failed. Check output above for details.');
    console.log('   Common fixes:');
    console.log('   - Re-run chunk-01-setup.mjs if fields/objects are missing');
    console.log('   - Run seed-products.mjs if product count is wrong');
    console.log('   - Check Twenty UI for field name mismatches');
    process.exit(1);
  } else {
    console.log('🎉 All Chunk 01 acceptance tests passed!');
    console.log('   Ready to proceed to Chunk 02 (Sidecar Service).');
  }
}

main().catch(err => {
  console.error('💥 Error:', err.message);
  process.exit(1);
});
