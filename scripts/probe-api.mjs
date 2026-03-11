#!/usr/bin/env node
/**
 * Probes Twenty's Metadata GraphQL API and REST API to discover
 * the actual schema, mutation names, and endpoint paths.
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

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

async function gqlProbe(label, query) {
  console.log(`\n─── ${label} ───`);
  try {
    const res = await fetch(`${TWENTY_URL}/metadata`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${TWENTY_API_KEY}`,
      },
      body: JSON.stringify({ query }),
    });
    const json = await res.json();
    console.log(JSON.stringify(json, null, 2).slice(0, 4000));
  } catch (err) {
    console.log(`  Error: ${err.message}`);
  }
}

async function restProbe(label, path) {
  console.log(`\n─── ${label} ───`);
  try {
    const res = await fetch(`${TWENTY_URL}${path}`, {
      headers: { 'Authorization': `Bearer ${TWENTY_API_KEY}` },
    });
    const text = await res.text();
    console.log(`  Status: ${res.status}`);
    if (text.startsWith('{') || text.startsWith('[')) {
      console.log(JSON.stringify(JSON.parse(text), null, 2).slice(0, 2000));
    } else {
      console.log(`  Response (first 200): ${text.slice(0, 200)}`);
    }
  } catch (err) {
    console.log(`  Error: ${err.message}`);
  }
}

async function main() {
  console.log('╔══════════════════════════════════════════╗');
  console.log('║  Twenty API Probe                        ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log(`Target: ${TWENTY_URL}`);

  // 1. All available mutations
  await gqlProbe('All Mutations', `{
    __schema {
      mutationType {
        fields { name }
      }
    }
  }`);

  // 2. Field creation input types
  await gqlProbe('CreateOneFieldMetadataInput', `{
    __type(name: "CreateOneFieldMetadataInput") {
      name
      inputFields { name type { name kind ofType { name kind } } }
    }
  }`);

  await gqlProbe('CreateFieldInput', `{
    __type(name: "CreateFieldInput") {
      name
      inputFields { name type { name kind ofType { name kind } } }
    }
  }`);

  // 3. Object creation input types
  await gqlProbe('CreateObjectInput', `{
    __type(name: "CreateObjectInput") {
      name
      inputFields { name type { name kind ofType { name kind } } }
    }
  }`);

  await gqlProbe('CreateOneObjectInput', `{
    __type(name: "CreateOneObjectInput") {
      name
      inputFields { name type { name kind ofType { name kind } } }
    }
  }`);

  // 4. Update field input type
  await gqlProbe('UpdateOneFieldMetadataInput', `{
    __type(name: "UpdateOneFieldMetadataInput") {
      name
      inputFields { name type { name kind ofType { name kind } } }
    }
  }`);

  // 5. FieldMetadataType enum values
  await gqlProbe('FieldMetadataType enum', `{
    __type(name: "FieldMetadataType") {
      enumValues { name }
    }
  }`);

  // 6. Relation input type
  await gqlProbe('RelationMetadataType enum', `{
    __type(name: "RelationMetadataType") {
      enumValues { name }
    }
  }`);

  await gqlProbe('CreateOneRelationInput', `{
    __type(name: "CreateOneRelationInput") {
      name
      inputFields { name type { name kind ofType { name kind } } }
    }
  }`);

  // 7. REST API paths
  await restProbe('REST /api', '/api');
  await restProbe('REST /api/', '/api/');
  await restProbe('REST /rest', '/rest');
  await restProbe('REST /rest/metadata/fields', '/rest/metadata/fields');
  await restProbe('OpenAPI core', '/open-api/core');

  console.log('\n─── Done ───');
}

main().catch(err => console.error('Error:', err.message));
