#!/usr/bin/env node
/**
 * TRH CRM — Seed Products
 *
 * Seeds the 29 products from HubSpot into Twenty's Product custom object
 * via the REST API.
 *
 * Usage:
 *   cd scripts/
 *   node seed-products.mjs
 *
 * Prerequisites:
 *   - chunk-01-setup.mjs has been run (Product object exists)
 *   - .env has TWENTY_URL and TWENTY_API_KEY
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
const REST_URL = `${TWENTY_URL}/rest/core`;

if (!TWENTY_API_KEY) {
  console.error('❌ TWENTY_API_KEY not set.');
  process.exit(1);
}

// ─── REST Helper ──────────────────────────────────────────────────────────────
async function restPost(path, body) {
  const res = await fetch(`${REST_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TWENTY_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  const json = await res.json();
  if (!res.ok) {
    throw new Error(`${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  }
  return json;
}

async function restGet(path) {
  const res = await fetch(`${REST_URL}${path}`, {
    headers: { 'Authorization': `Bearer ${TWENTY_API_KEY}` },
  });
  return res.json();
}

// ─── Product Catalog (from HubSpot export) ────────────────────────────────────
// All 29 products with exact names, prices, and metadata from HubSpot

const PRODUCTS = [
  // ── Core TRH Subscriptions ──
  { name: 'Free Trial', category: 'CORE_TRH', price: 0, billingPeriod: 'MONTHLY', displayOrder: 1, description: 'Unlimited Users, One Month Free Trial, Cancel Any Time' },
  { name: 'Core - Monthly', category: 'CORE_TRH', price: 199, billingPeriod: 'MONTHLY', displayOrder: 2 },
  { name: 'Core - Annual', category: 'CORE_TRH', price: 2150, billingPeriod: 'ANNUAL', displayOrder: 3 },
  { name: 'Core - Annual - 2 Year', category: 'CORE_TRH', price: 4300, billingPeriod: 'MULTI_YEAR', displayOrder: 4 },
  { name: 'Core - Annual - 3 Year', category: 'CORE_TRH', price: 6450, billingPeriod: 'MULTI_YEAR', displayOrder: 5 },
  { name: 'Launch - Monthly', category: 'CORE_TRH', price: 399, billingPeriod: 'MONTHLY', displayOrder: 6 },
  { name: 'Launch - Annual', category: 'CORE_TRH', price: 4310, billingPeriod: 'ANNUAL', displayOrder: 7 },
  { name: 'Launch - Annual - 2 Year', category: 'CORE_TRH', price: 8620, billingPeriod: 'MULTI_YEAR', displayOrder: 8 },
  { name: 'Launch - Annual - 3 Year', category: 'CORE_TRH', price: 12930, billingPeriod: 'MULTI_YEAR', displayOrder: 9 },
  { name: 'Growth - Monthly', category: 'CORE_TRH', price: 699, billingPeriod: 'MONTHLY', displayOrder: 10 },
  { name: 'Growth - Annual', category: 'CORE_TRH', price: 7550, billingPeriod: 'ANNUAL', displayOrder: 11 },
  { name: 'Growth - Annual - 2 Year', category: 'CORE_TRH', price: 15100, billingPeriod: 'MULTI_YEAR', displayOrder: 12 },
  { name: 'Growth - Annual - 3 Year', category: 'CORE_TRH', price: 22650, billingPeriod: 'MULTI_YEAR', displayOrder: 13 },
  { name: 'Enterprise+ - Monthly', category: 'CORE_TRH', price: 999, billingPeriod: 'MONTHLY', displayOrder: 14 },
  { name: 'Enterprise+ - Annual', category: 'CORE_TRH', price: 10790, billingPeriod: 'ANNUAL', displayOrder: 15 },
  { name: 'Enterprise+ - Annual - 2 Year', category: 'CORE_TRH', price: 21580, billingPeriod: 'MULTI_YEAR', displayOrder: 16 },
  { name: 'Enterprise+ - Annual - 3 Year', category: 'CORE_TRH', price: 32370, billingPeriod: 'MULTI_YEAR', displayOrder: 17 },

  // ── BI Genius Standalone ──
  { name: 'BI Genius Starter Monthly', category: 'BI_GENIUS', price: 99, billingPeriod: 'MONTHLY', displayOrder: 18 },
  { name: 'BI Genius Monthly PRO', category: 'BI_GENIUS', price: 299, billingPeriod: 'MONTHLY', displayOrder: 19 },
  { name: 'BI Genius Monthly Scale', category: 'BI_GENIUS', price: 499, billingPeriod: 'MONTHLY', displayOrder: 20 },

  // ── Seats & Add-Ons ──
  { name: 'Content Admin Seat - Monthly', category: 'SEATS_ADDONS', price: 10, billingPeriod: 'MONTHLY', displayOrder: 21 },
  { name: 'Content Admin Seat - Annual', category: 'SEATS_ADDONS', price: 108, billingPeriod: 'ANNUAL', displayOrder: 22 },
  { name: 'Platform Admin Seat - Monthly', category: 'SEATS_ADDONS', price: 20, billingPeriod: 'MONTHLY', displayOrder: 23 },
  { name: 'Platform Admin Seat - Annual', category: 'SEATS_ADDONS', price: 216, billingPeriod: 'ANNUAL', displayOrder: 24 },
  { name: 'User Management', category: 'SEATS_ADDONS', price: 150, billingPeriod: 'MONTHLY', displayOrder: 25 },

  // ── Services & Fees ──
  { name: 'Professional Services', category: 'SERVICES', price: 800, billingPeriod: 'MONTHLY', displayOrder: 26, description: '4 Hour Blocks of Professional Services. Hours can be banked/carried over for up to 12 months.' },
  { name: 'Premier Support', category: 'SERVICES', price: 459, billingPeriod: 'MONTHLY', displayOrder: 27, description: 'Includes 3 hours of premier support per month. Time cannot be banked/carried forward.' },
  { name: 'Manual Deployment Administration Fee', category: 'SERVICES', price: 920, billingPeriod: 'ONE_TIME', displayOrder: 28 },
  { name: 'Manual Billing Administration Fee', category: 'SERVICES', price: 459, billingPeriod: 'ONE_TIME', displayOrder: 29 },
];

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  TRH CRM — Product Seed (29 products)                  ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');

  // First check if products already exist
  console.log('Checking for existing products...');
  let existing;
  try {
    existing = await restGet('/products?limit=50');
  } catch (err) {
    console.error('❌ Failed to query products. Has the Product object been created?');
    console.error(`   Run chunk-01-setup.mjs first.`);
    console.error(`   Error: ${err.message}`);
    process.exit(1);
  }

  // Twenty REST API may return data in different formats depending on version
  const existingProducts = existing?.data?.products || existing?.products || existing?.data || [];
  const existingCount = Array.isArray(existingProducts) ? existingProducts.length : 0;

  if (existingCount >= 29) {
    console.log(`⏭️  ${existingCount} products already exist. Skipping seed.`);
    console.log('   To re-seed, delete existing products first.');
    return;
  }

  if (existingCount > 0) {
    console.log(`⚠️  ${existingCount} products already exist. Creating remaining ones...`);
    // Get names of existing products
    const existingNames = new Set(
      existingProducts.map(p => p.name || p.properties?.name).filter(Boolean)
    );
    var productsToCreate = PRODUCTS.filter(p => !existingNames.has(p.name));
    console.log(`   ${productsToCreate.length} products to create.`);
  } else {
    var productsToCreate = PRODUCTS;
  }

  // Create products
  let created = 0;
  let errored = 0;

  for (const product of productsToCreate) {
    try {
      // Build the record — Twenty REST API expects flat field names
      const record = {
        name: product.name,
        category: product.category,
        // CURRENCY fields in Twenty are stored as { amountMicros, currencyCode }
        price: { amountMicros: product.price * 1_000_000, currencyCode: 'USD' },
        billingPeriod: product.billingPeriod,
        isActive: true,
        displayOrder: product.displayOrder,
      };

      if (product.description) {
        record.description = product.description;
      }

      await restPost('/products', record);
      console.log(`  ✅ ${product.name} — $${product.price}`);
      created++;
    } catch (err) {
      // If currency field format is wrong, try without micros conversion
      if (err.message.includes('amountMicros') || err.message.includes('currency')) {
        try {
          const record = {
            name: product.name,
            category: product.category,
            price: product.price, // Try as plain number
            billingPeriod: product.billingPeriod,
            isActive: true,
            displayOrder: product.displayOrder,
          };
          if (product.description) record.description = product.description;
          await restPost('/products', record);
          console.log(`  ✅ ${product.name} — $${product.price} (plain price format)`);
          created++;
          continue;
        } catch (retryErr) {
          // Fall through to error
        }
      }
      console.error(`  ❌ ${product.name}: ${err.message}`);
      errored++;
    }
  }

  console.log('');
  console.log(`Done: ${created} created, ${errored} errors`);
  if (errored > 0) {
    console.log('');
    console.log('If you see CURRENCY format errors, Twenty may expect a different');
    console.log('price format. Check the Product object in Twenty UI to verify');
    console.log('the Price field type, then adjust the script accordingly.');
  }
  console.log('');
}

main().catch(err => {
  console.error('💥 Unhandled error:', err.message);
  process.exit(1);
});
