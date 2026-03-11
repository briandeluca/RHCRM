#!/usr/bin/env node
/**
 * TRH CRM — Chunk 01 Setup Script (v2 — fixed for Twenty's actual API)
 *
 * Automates creation of all custom fields, custom objects, relations,
 * and pipeline stages on a running Twenty CRM instance via the Metadata GraphQL API.
 *
 * Usage:
 *   cd scripts/
 *   node chunk-01-setup.mjs
 *
 * Prerequisites:
 *   - Twenty running at TWENTY_URL (default http://localhost:3000)
 *   - Valid API key in .env or TWENTY_API_KEY env var
 *   - Node.js 18+ (for native fetch)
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
} catch { /* .env is optional if vars are set in environment */ }

// ─── Config ───────────────────────────────────────────────────────────────────
const TWENTY_URL = process.env.TWENTY_URL || 'http://localhost:3000';
const TWENTY_API_KEY = process.env.TWENTY_API_KEY;
const METADATA_URL = `${TWENTY_URL}/metadata`;

if (!TWENTY_API_KEY) {
  console.error('❌ TWENTY_API_KEY not set. Add it to .env or export it.');
  process.exit(1);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
let requestCount = 0;

async function gql(query, variables = {}) {
  requestCount++;
  const res = await fetch(METADATA_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TWENTY_API_KEY}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`);
  }

  const json = await res.json();
  if (json.errors) {
    const msg = json.errors[0]?.message || '';
    if (msg.includes('already exists') || msg.includes('duplicate')) {
      return { __skipped: true, message: msg };
    }
    throw new Error(`GraphQL: ${msg}`);
  }
  return json.data;
}

function log(phase, msg) {
  console.log(`[${phase}] ${msg}`);
}

function ok(phase, msg) {
  console.log(`  ✅ ${msg}`);
}

function skip(phase, msg) {
  console.log(`  ⏭️  ${msg} (already exists)`);
}

function fail(phase, msg, err) {
  console.error(`  ❌ ${msg}: ${err.message}`);
}

// ─── Phase 1: Discover Existing Objects ───────────────────────────────────────
async function discoverObjects() {
  log('DISCOVER', 'Querying metadata for existing objects...');

  const data = await gql(`{
    objects(paging: { first: 100 }) {
      edges {
        node {
          id
          nameSingular
          namePlural
          labelSingular
          labelPlural
          isCustom
          fields(paging: { first: 300 }) {
            edges {
              node {
                id
                name
                label
                type
                isCustom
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
      nameSingular: obj.nameSingular,
      namePlural: obj.namePlural,
      label: obj.labelSingular,
      isCustom: obj.isCustom,
      fields: obj.fields.edges.map(e => ({
        id: e.node.id,
        name: e.node.name,
        label: e.node.label,
        type: e.node.type,
        isCustom: e.node.isCustom,
      })),
    };
  }

  const objectCount = Object.keys(objects).length;
  ok('DISCOVER', `Found ${objectCount} objects`);

  for (const name of ['person', 'company', 'opportunity']) {
    if (objects[name]) {
      ok('DISCOVER', `  ${name} → ${objects[name].id} (${objects[name].fields.length} fields)`);
    } else {
      fail('DISCOVER', `Missing expected object: ${name}`, new Error('not found'));
    }
  }

  return objects;
}

// ─── Phase 2: Create Custom Fields ───────────────────────────────────────────
// Uses mutation: createOneField (not createOneFieldMetadataItem)

async function createField(objectId, objectName, field) {
  const input = {
    objectMetadataId: objectId,
    name: field.name,
    label: field.label,
    type: field.type,
    description: field.description || '',
  };

  if (field.type === 'SELECT' && field.options) {
    input.options = field.options;
  }

  if (field.defaultValue !== undefined) {
    input.defaultValue = field.defaultValue;
  }

  try {
    const result = await gql(`
      mutation CreateField($input: CreateOneFieldMetadataInput!) {
        createOneField(input: $input) {
          id
          name
          label
          type
        }
      }
    `, { input: { field: input } });

    if (result.__skipped) {
      skip('FIELDS', `${objectName}.${field.name}`);
      return { skipped: true };
    }

    ok('FIELDS', `${objectName}.${field.name} (${field.type})`);
    return result.createOneField;
  } catch (err) {
    if (err.message.includes('already exists') || err.message.includes('duplicate')) {
      skip('FIELDS', `${objectName}.${field.name}`);
      return { skipped: true };
    }
    fail('FIELDS', `${objectName}.${field.name}`, err);
    return { error: err.message };
  }
}

// Select option helper
function selectOpts(...items) {
  const colors = ['green', 'turquoise', 'sky', 'blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'gray'];
  return items.map((item, i) => ({
    label: item.label || item,
    value: item.value || item.replace(/\s+/g, '_').toUpperCase(),
    color: item.color || colors[i % colors.length],
    position: i,
  }));
}

// ─── Field Definitions ────────────────────────────────────────────────────────

const PERSON_FIELDS = [
  {
    name: 'lifecycleStage',
    label: 'Lifecycle Stage',
    type: 'SELECT',
    description: 'Current stage in the customer lifecycle',
    options: selectOpts(
      { label: 'Lead', value: 'LEAD', color: 'gray' },
      { label: 'MQL', value: 'MQL', color: 'sky' },
      { label: 'SQL', value: 'SQL', color: 'blue' },
      { label: 'Opportunity', value: 'OPPORTUNITY', color: 'purple' },
      { label: 'Customer', value: 'CUSTOMER', color: 'green' },
      { label: 'Churned', value: 'CHURNED', color: 'red' },
      { label: 'Evangelist', value: 'EVANGELIST', color: 'turquoise' },
      { label: 'Junk', value: 'JUNK', color: 'orange' },
    ),
  },
  { name: 'leadSource', label: 'Lead Source', type: 'TEXT', description: 'Original source of the lead' },
  { name: 'stripeCustomerId', label: 'Stripe Customer ID', type: 'TEXT', description: 'Stripe customer ID for billing' },
  { name: 'icpFit', label: 'ICP Fit', type: 'NUMBER', description: 'ICP fit score (1-5)' },
  { name: 'icpConfidence', label: 'ICP Confidence', type: 'NUMBER', description: 'AI confidence in ICP score (0-100)' },
  { name: 'icpReasoning', label: 'ICP Reasoning', type: 'TEXT', description: 'AI explanation for ICP classification' },
  { name: 'leadScore', label: 'Lead Score', type: 'NUMBER', description: 'Composite lead score' },
  { name: 'buyerPersona', label: 'Buyer Persona', type: 'TEXT', description: 'Matched buyer persona' },
];

const COMPANY_FIELDS = [
  { name: 'queryId', label: 'Query ID', type: 'TEXT', description: 'RH QueryID from License DB' },
  { name: 'biGeniusQueryId', label: 'BI Genius Query ID', type: 'TEXT', description: 'BI Genius QueryID from License DB' },
  { name: 'rhSubscription', label: 'RH Subscription', type: 'TEXT', description: 'RH subscription tier from License DB' },
  { name: 'biGeniusSubscription', label: 'BI Genius Subscription', type: 'TEXT', description: 'BI Genius subscription tier' },
  { name: 'rhVersion', label: 'RH Version', type: 'TEXT', description: 'Current RH version' },
  { name: 'biGeniusVersion', label: 'BI Genius Version', type: 'TEXT', description: 'Current BI Genius version' },
  { name: 'applicationUrl', label: 'Application URL', type: 'LINKS', description: 'Customer RH application URL' },
  { name: 'biGeniusUrl', label: 'BI Genius URL', type: 'LINKS', description: 'Customer BI Genius application URL' },
  { name: 'paymentTerm', label: 'Payment Term', type: 'TEXT', description: 'Payment terms (monthly, annual, etc.)' },
  { name: 'renewalDate', label: 'Renewal Date', type: 'DATE', description: 'Next subscription renewal date' },
  { name: 'contentAdminSeats', label: 'Content Admin Seats', type: 'NUMBER', description: 'Licensed content admin seats' },
  { name: 'platformAdminSeats', label: 'Platform Admin Seats', type: 'NUMBER', description: 'Licensed platform admin seats' },
  { name: 'installAttemptedAt', label: 'Install Attempted At', type: 'DATE_TIME', description: 'When install was first attempted' },
  { name: 'installStartedAt', label: 'Install Started At', type: 'DATE_TIME', description: 'When install process started' },
  { name: 'installCompletedAt', label: 'Install Completed At', type: 'DATE_TIME', description: 'When install completed' },
  { name: 'mrr', label: 'MRR', type: 'CURRENCY', description: 'Monthly Recurring Revenue' },
  { name: 'arr', label: 'ARR', type: 'CURRENCY', description: 'Annual Recurring Revenue' },
  { name: 'healthScore', label: 'Health Score', type: 'NUMBER', description: 'Customer health score (0-100)' },
  { name: 'churnRisk', label: 'Churn Risk', type: 'BOOLEAN', description: 'Flagged for churn risk' },
];

const OPPORTUNITY_FIELDS = [
  { name: 'mrr', label: 'MRR', type: 'CURRENCY', description: 'Deal monthly recurring revenue' },
  { name: 'arr', label: 'ARR', type: 'CURRENCY', description: 'Deal annual recurring revenue' },
  {
    name: 'primaryInterest',
    label: 'Primary Interest',
    type: 'SELECT',
    description: 'Primary product interest',
    options: selectOpts(
      { label: 'Reporting Hub', value: 'RH', color: 'blue' },
      { label: 'BI Genius', value: 'BI_GENIUS', color: 'purple' },
      { label: 'Both', value: 'BOTH', color: 'green' },
    ),
  },
  { name: 'trialStart', label: 'Trial Start', type: 'DATE', description: 'Trial start date' },
  { name: 'trialEnd', label: 'Trial End', type: 'DATE', description: 'Trial end date' },
  { name: 'trialExtensionEnd', label: 'Trial Extension End', type: 'DATE', description: 'Extended trial end date' },
  { name: 'leadSource', label: 'Lead Source', type: 'TEXT', description: 'Deal origination source' },
  { name: 'closedReason', label: 'Closed Reason', type: 'TEXT', description: 'Free-text reason for close' },
  {
    name: 'closedReasonCategory',
    label: 'Closed Reason Category',
    type: 'SELECT',
    description: 'Standardized close reason',
    options: selectOpts(
      { label: 'Budget', value: 'BUDGET', color: 'orange' },
      { label: 'Timing', value: 'TIMING', color: 'yellow' },
      { label: 'Competitor', value: 'COMPETITOR', color: 'red' },
      { label: 'No Need', value: 'NO_NEED', color: 'gray' },
      { label: 'No Response', value: 'NO_RESPONSE', color: 'pink' },
      { label: 'Other', value: 'OTHER', color: 'sky' },
    ),
  },
  { name: 'dormantStatus', label: 'Dormant Status', type: 'TEXT', description: 'Dormancy tracking flag' },
  { name: 'churnRisk', label: 'Churn Risk', type: 'BOOLEAN', description: 'Deal flagged for churn risk' },
  { name: 'churnRiskReason', label: 'Churn Risk Reason', type: 'TEXT', description: 'Why this deal is at risk' },
  { name: 'aiSummary', label: 'AI Summary', type: 'TEXT', description: 'AI-generated deal summary' },
  { name: 'aiSummaryGeneratedAt', label: 'AI Summary Generated At', type: 'DATE_TIME', description: 'When AI summary was last generated' },
];

async function createFieldsOnObject(objects, objectName, fields) {
  const obj = objects[objectName];
  if (!obj) {
    fail('FIELDS', `Object "${objectName}" not found`, new Error('missing'));
    return;
  }

  log('FIELDS', `Adding ${fields.length} fields to ${objectName} (${obj.id})...`);
  const existingNames = new Set(obj.fields.map(f => f.name));

  let created = 0, skipped = 0, errored = 0;
  for (const field of fields) {
    if (existingNames.has(field.name)) {
      skip('FIELDS', `${objectName}.${field.name}`);
      skipped++;
      continue;
    }
    const result = await createField(obj.id, objectName, field);
    if (result?.error) errored++;
    else if (result?.skipped) skipped++;
    else created++;
  }

  log('FIELDS', `${objectName}: ${created} created, ${skipped} skipped, ${errored} errors`);
}

// ─── Phase 3: Create Custom Objects ──────────────────────────────────────────
// Uses createOneObject with CreateObjectInput (no labelIdentifier/imageIdentifier fields)

async function createCustomObject(def) {
  try {
    const result = await gql(`
      mutation CreateObject($input: CreateOneObjectInput!) {
        createOneObject(input: $input) {
          id
          nameSingular
          namePlural
          labelSingular
          labelPlural
        }
      }
    `, {
      input: {
        object: {
          nameSingular: def.nameSingular,
          namePlural: def.namePlural,
          labelSingular: def.labelSingular,
          labelPlural: def.labelPlural,
          description: def.description || '',
          icon: def.icon || 'IconBox',
        }
      }
    });

    if (result.__skipped) {
      skip('OBJECTS', def.labelSingular);
      return null;
    }

    ok('OBJECTS', `Created ${def.labelSingular} (${result.createOneObject.id})`);
    return result.createOneObject;
  } catch (err) {
    if (err.message.includes('already exists') || err.message.includes('duplicate')) {
      skip('OBJECTS', def.labelSingular);
      return null;
    }
    fail('OBJECTS', def.labelSingular, err);
    return null;
  }
}

// ─── Phase 4: Create Relations ────────────────────────────────────────────────
// In this Twenty version, relations are created via field creation with
// type=RELATION and a relationCreationPayload, not a separate mutation.

async function createRelation(def) {
  try {
    const input = {
      objectMetadataId: def.fromObjectId,
      name: def.fromName,
      label: def.fromLabel,
      type: 'RELATION',
      description: `Relation from ${def.fromLabel} to ${def.toLabel}`,
      icon: def.fromIcon || 'IconArrowRight',
      relationCreationPayload: {
        relationType: def.relationType,
        targetObjectMetadataId: def.toObjectId,
        targetFieldLabel: def.toLabel,
        sourceFieldLabel: def.fromLabel,
      },
    };

    const result = await gql(`
      mutation CreateRelationField($input: CreateOneFieldMetadataInput!) {
        createOneField(input: $input) {
          id
          name
          label
          type
        }
      }
    `, { input: { field: input } });

    if (result.__skipped) {
      skip('RELATIONS', `${def.fromLabel} → ${def.toLabel}`);
      return;
    }

    ok('RELATIONS', `${def.fromLabel} → ${def.toLabel}`);
  } catch (err) {
    if (err.message.includes('already exists') || err.message.includes('duplicate')) {
      skip('RELATIONS', `${def.fromLabel} → ${def.toLabel}`);
      return;
    }
    fail('RELATIONS', `${def.fromLabel} → ${def.toLabel}`, err);
  }
}

// ─── Phase 5: Pipeline Stage Configuration ───────────────────────────────────
// Uses mutation: updateOneField (not updateOneFieldMetadataItem)

async function configurePipelineStages(objects) {
  log('PIPELINE', 'Configuring opportunity pipeline stages...');

  const opp = objects['opportunity'];
  if (!opp) {
    fail('PIPELINE', 'Opportunity object not found', new Error('missing'));
    return;
  }

  const stageField = opp.fields.find(f => f.name === 'stage');
  if (!stageField) {
    fail('PIPELINE', 'Stage field not found on opportunity', new Error('missing'));
    log('PIPELINE', 'Available fields: ' + opp.fields.map(f => f.name).join(', '));
    return;
  }

  const stages = [
    { label: 'Interested', value: 'INTERESTED', color: 'gray', position: 0 },
    { label: 'Attempted Contact', value: 'ATTEMPTED_CONTACT', color: 'yellow', position: 1 },
    { label: 'Connected', value: 'CONNECTED', color: 'orange', position: 2 },
    { label: 'Discovery Meeting', value: 'DISCOVERY_MEETING', color: 'sky', position: 3 },
    { label: 'Verbal Go-Forward', value: 'VERBAL_GO_FORWARD', color: 'blue', position: 4 },
    { label: 'Trial', value: 'TRIAL', color: 'turquoise', position: 5 },
    { label: 'Negotiation', value: 'NEGOTIATION', color: 'purple', position: 6 },
    { label: 'Closed Won', value: 'CLOSED_WON', color: 'green', position: 7 },
    { label: 'Closed Lost', value: 'CLOSED_LOST', color: 'red', position: 8 },
  ];

  try {
    const result = await gql(`
      mutation UpdateField($input: UpdateOneFieldMetadataInput!) {
        updateOneField(input: $input) {
          id
          name
          options
        }
      }
    `, {
      input: {
        id: stageField.id,
        update: {
          options: stages,
        }
      }
    });

    if (result.__skipped) {
      skip('PIPELINE', 'Stage options');
    } else {
      ok('PIPELINE', `Set ${stages.length} pipeline stages`);
    }
  } catch (err) {
    fail('PIPELINE', 'Stage update', err);
    log('PIPELINE', 'You may need to set pipeline stages manually via Twenty UI:');
    log('PIPELINE', '  Settings > Data Model > Opportunity > Stage field > edit options');
    stages.forEach((s, i) => log('PIPELINE', `  ${i + 1}. ${s.label}`));
  }
}

// ─── Main Execution ──────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  TRH CRM — Chunk 01 Setup  (v2)                        ║');
  console.log('║  Custom Objects, Fields & Pipeline Stages               ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`Target: ${TWENTY_URL}`);
  console.log(`API Key: ${TWENTY_API_KEY.slice(0, 20)}...`);
  console.log('');

  // ── Phase 1: Discover ──
  let objects;
  try {
    objects = await discoverObjects();
  } catch (err) {
    console.error('');
    console.error('❌ Failed to connect to Twenty metadata API.');
    console.error(`   URL: ${METADATA_URL}`);
    console.error(`   Error: ${err.message}`);
    console.error('');
    console.error('Troubleshooting:');
    console.error('  1. Is Twenty running? Check: docker compose ps');
    console.error('  2. Is the URL correct? Try: curl -s ' + TWENTY_URL + '/healthz');
    console.error('  3. Is the API key valid? Check Settings > Developers in Twenty UI');
    process.exit(1);
  }

  // ── Phase 2: Custom Fields on Existing Objects ──
  console.log('');
  console.log('═══ PHASE 2: Custom Fields on Existing Objects ═══');
  await createFieldsOnObject(objects, 'person', PERSON_FIELDS);
  await createFieldsOnObject(objects, 'company', COMPANY_FIELDS);
  await createFieldsOnObject(objects, 'opportunity', OPPORTUNITY_FIELDS);

  // ── Phase 3: Custom Objects ──
  console.log('');
  console.log('═══ PHASE 3: Custom Objects ═══');

  log('OBJECTS', 'Creating Ticket object...');
  await createCustomObject({
    nameSingular: 'ticket',
    namePlural: 'tickets',
    labelSingular: 'Ticket',
    labelPlural: 'Tickets',
    description: 'Support tickets for customer issues',
    icon: 'IconTicket',
  });

  log('OBJECTS', 'Creating Contact Attribution object...');
  await createCustomObject({
    nameSingular: 'contactAttribution',
    namePlural: 'contactAttributions',
    labelSingular: 'Contact Attribution',
    labelPlural: 'Contact Attributions',
    description: 'Marketing attribution touchpoints for contacts',
    icon: 'IconTarget',
  });

  log('OBJECTS', 'Creating Product object...');
  await createCustomObject({
    nameSingular: 'product',
    namePlural: 'products',
    labelSingular: 'Product',
    labelPlural: 'Products',
    description: 'TRH product catalog',
    icon: 'IconPackage',
  });

  // Re-discover to get IDs of newly created objects
  console.log('');
  log('DISCOVER', 'Re-discovering objects after creation...');
  objects = await discoverObjects();

  // ── Phase 3b: Fields on Custom Objects ──
  console.log('');
  console.log('═══ PHASE 3b: Fields on Custom Objects ═══');

  const TICKET_FIELDS = [
    { name: 'subject', label: 'Subject', type: 'TEXT', description: 'Ticket subject line' },
    { name: 'description', label: 'Description', type: 'TEXT', description: 'Detailed ticket description' },
    {
      name: 'priority',
      label: 'Priority',
      type: 'SELECT',
      description: 'Ticket priority level',
      options: selectOpts(
        { label: 'Low', value: 'LOW', color: 'gray' },
        { label: 'Medium', value: 'MEDIUM', color: 'yellow' },
        { label: 'High', value: 'HIGH', color: 'orange' },
        { label: 'Urgent', value: 'URGENT', color: 'red' },
      ),
    },
    {
      name: 'stage',
      label: 'Stage',
      type: 'SELECT',
      description: 'Current ticket stage',
      options: selectOpts(
        { label: 'New', value: 'NEW', color: 'sky' },
        { label: 'Waiting on Contact', value: 'WAITING_ON_CONTACT', color: 'yellow' },
        { label: 'Waiting on Us', value: 'WAITING_ON_US', color: 'orange' },
        { label: 'Closed', value: 'CLOSED', color: 'green' },
      ),
    },
    { name: 'category', label: 'Category', type: 'TEXT', description: 'Ticket category' },
    {
      name: 'source',
      label: 'Source',
      type: 'SELECT',
      description: 'How the ticket was submitted',
      options: selectOpts(
        { label: 'Email', value: 'EMAIL', color: 'blue' },
        { label: 'Chat', value: 'CHAT', color: 'green' },
        { label: 'Form', value: 'FORM', color: 'purple' },
        { label: 'Manual', value: 'MANUAL', color: 'gray' },
      ),
    },
    {
      name: 'sentiment',
      label: 'Sentiment',
      type: 'SELECT',
      description: 'AI-detected customer sentiment',
      options: selectOpts(
        { label: 'Positive', value: 'POSITIVE', color: 'green' },
        { label: 'Neutral', value: 'NEUTRAL', color: 'gray' },
        { label: 'Negative', value: 'NEGATIVE', color: 'red' },
      ),
    },
    { name: 'slaFirstResponseDeadline', label: 'SLA First Response Deadline', type: 'DATE_TIME', description: 'Deadline for first response' },
    { name: 'slaCloseDeadline', label: 'SLA Close Deadline', type: 'DATE_TIME', description: 'Deadline for resolution' },
    {
      name: 'slaFirstResponseStatus',
      label: 'SLA First Response Status',
      type: 'SELECT',
      description: 'SLA first response tracking',
      options: selectOpts(
        { label: 'Pending', value: 'PENDING', color: 'yellow' },
        { label: 'Met', value: 'MET', color: 'green' },
        { label: 'Breached', value: 'BREACHED', color: 'red' },
      ),
    },
    {
      name: 'slaCloseStatus',
      label: 'SLA Close Status',
      type: 'SELECT',
      description: 'SLA close tracking',
      options: selectOpts(
        { label: 'Pending', value: 'PENDING', color: 'yellow' },
        { label: 'Met', value: 'MET', color: 'green' },
        { label: 'Breached', value: 'BREACHED', color: 'red' },
      ),
    },
    { name: 'firstResponseAt', label: 'First Response At', type: 'DATE_TIME', description: 'When first response was sent' },
    { name: 'closedAt', label: 'Closed At', type: 'DATE_TIME', description: 'When ticket was closed' },
  ];

  const ATTRIBUTION_FIELDS = [
    {
      name: 'touchpointType',
      label: 'Touchpoint Type',
      type: 'SELECT',
      description: 'Type of attribution touchpoint',
      options: selectOpts(
        { label: 'First Touch', value: 'FIRST_TOUCH', color: 'green' },
        { label: 'Last Touch', value: 'LAST_TOUCH', color: 'blue' },
        { label: 'Session', value: 'SESSION', color: 'gray' },
      ),
    },
    { name: 'source', label: 'Source', type: 'TEXT', description: 'UTM source' },
    { name: 'medium', label: 'Medium', type: 'TEXT', description: 'UTM medium' },
    { name: 'campaign', label: 'Campaign', type: 'TEXT', description: 'UTM campaign' },
    { name: 'content', label: 'Content', type: 'TEXT', description: 'UTM content' },
    { name: 'term', label: 'Term', type: 'TEXT', description: 'UTM term' },
    { name: 'clickId', label: 'Click ID', type: 'TEXT', description: 'Ad platform click ID' },
    {
      name: 'clickIdType',
      label: 'Click ID Type',
      type: 'SELECT',
      description: 'Which ad platform generated the click ID',
      options: selectOpts(
        { label: 'Google', value: 'GOOGLE', color: 'blue' },
        { label: 'LinkedIn', value: 'LINKEDIN', color: 'sky' },
        { label: 'Facebook', value: 'FACEBOOK', color: 'purple' },
        { label: 'Bing', value: 'BING', color: 'yellow' },
      ),
    },
    { name: 'landingPage', label: 'Landing Page', type: 'TEXT', description: 'First page visited' },
    { name: 'referringUrl', label: 'Referring URL', type: 'TEXT', description: 'HTTP referrer' },
    { name: 'capturedAt', label: 'Captured At', type: 'DATE_TIME', description: 'When this touchpoint was captured' },
  ];

  const PRODUCT_FIELDS = [
    {
      name: 'category',
      label: 'Category',
      type: 'SELECT',
      description: 'Product category',
      options: selectOpts(
        { label: 'Core TRH', value: 'CORE_TRH', color: 'blue' },
        { label: 'BI Genius', value: 'BI_GENIUS', color: 'purple' },
        { label: 'Seats & Add-Ons', value: 'SEATS_ADDONS', color: 'turquoise' },
        { label: 'Services', value: 'SERVICES', color: 'orange' },
      ),
    },
    { name: 'price', label: 'Price', type: 'CURRENCY', description: 'Product price' },
    {
      name: 'billingPeriod',
      label: 'Billing Period',
      type: 'SELECT',
      description: 'How often this product is billed',
      options: selectOpts(
        { label: 'Monthly', value: 'MONTHLY', color: 'green' },
        { label: 'Annual', value: 'ANNUAL', color: 'blue' },
        { label: 'Multi-Year', value: 'MULTI_YEAR', color: 'purple' },
        { label: 'One-Time', value: 'ONE_TIME', color: 'gray' },
      ),
    },
    { name: 'isActive', label: 'Is Active', type: 'BOOLEAN', description: 'Whether product is currently available' },
    { name: 'displayOrder', label: 'Display Order', type: 'NUMBER', description: 'Sort order in catalog' },
  ];

  await createFieldsOnObject(objects, 'ticket', TICKET_FIELDS);
  await createFieldsOnObject(objects, 'contactAttribution', ATTRIBUTION_FIELDS);
  await createFieldsOnObject(objects, 'product', PRODUCT_FIELDS);

  // ── Phase 4: Relations ──
  console.log('');
  console.log('═══ PHASE 4: Relations ═══');

  const ticketMeta = objects['ticket'];
  const attrMeta = objects['contactAttribution'];
  const personMeta = objects['person'];
  const companyMeta = objects['company'];

  if (ticketMeta && personMeta) {
    await createRelation({
      relationType: 'MANY_TO_ONE',
      fromObjectId: ticketMeta.id,
      toObjectId: personMeta.id,
      fromName: 'contact',
      fromLabel: 'Contact',
      toName: 'tickets',
      toLabel: 'Tickets',
      fromIcon: 'IconUser',
      toIcon: 'IconTicket',
    });
  } else {
    fail('RELATIONS', 'Ticket→Person', new Error('ticket or person object not found'));
  }

  if (ticketMeta && companyMeta) {
    await createRelation({
      relationType: 'MANY_TO_ONE',
      fromObjectId: ticketMeta.id,
      toObjectId: companyMeta.id,
      fromName: 'company',
      fromLabel: 'Company',
      toName: 'tickets',
      toLabel: 'Tickets',
      fromIcon: 'IconBuilding',
      toIcon: 'IconTicket',
    });
  } else {
    fail('RELATIONS', 'Ticket→Company', new Error('ticket or company object not found'));
  }

  if (attrMeta && personMeta) {
    await createRelation({
      relationType: 'MANY_TO_ONE',
      fromObjectId: attrMeta.id,
      toObjectId: personMeta.id,
      fromName: 'contact',
      fromLabel: 'Contact',
      toName: 'contactAttributions',
      toLabel: 'Attributions',
      fromIcon: 'IconUser',
      toIcon: 'IconTarget',
    });
  } else {
    fail('RELATIONS', 'Attribution→Person', new Error('attribution or person object not found'));
  }

  // ── Phase 5: Pipeline Stages ──
  console.log('');
  console.log('═══ PHASE 5: Pipeline Stages ═══');
  await configurePipelineStages(objects);

  // ── Summary ──
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  Setup Complete                                         ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log(`  API requests made: ${requestCount}`);
  console.log('');
  console.log('Next steps:');
  console.log('  1. Run: node seed-products.mjs        (seed 29 products)');
  console.log('  2. Run: node verify-setup.mjs          (verify everything)');
  console.log('  3. Open Twenty UI and spot-check fields/objects');
  console.log('');
}

main().catch(err => {
  console.error('');
  console.error('💥 Unhandled error:', err.message);
  console.error(err.stack);
  process.exit(1);
});
