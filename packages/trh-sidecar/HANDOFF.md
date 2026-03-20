# TRH Sidecar — Handoff Document

> Last updated: 2026-03-11

## 1. System Overview

The TRH (The Reporting Hub) Sidecar is a NestJS application that runs as a Docker container alongside Twenty CRM. It shares Twenty's PostgreSQL database (using `trh_`-prefixed tables) and Redis instance.

**Purpose**: Ingest data from external services via webhooks and APIs, enrich CRM records, run AI-powered scoring, track website visitors, and sync everything into Twenty CRM.

**Deployment**: Docker Compose service `trh-sidecar` in `packages/twenty-docker/docker-compose.yml`. Depends on `db` (PostgreSQL) and `redis` containers. Connects to Twenty's API internally at `http://server:3000`.

```
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│  Twenty CRM  │◄──►│  PostgreSQL  │◄──►│ TRH Sidecar  │
│  (server)    │    │    (db)      │    │  (NestJS)    │
└──────────────┘    └──────────────┘    └──────────────┘
                    ┌──────────────┐         │
                    │    Redis     │◄────────┘
                    │  (BullMQ)   │
                    └──────────────┘
```

---

## 2. Recent Changes (Customer.io Email Engagement Pipeline)

### What was built
End-to-end email engagement tracking that feeds into attribution, AI scoring, and the admin dashboard:

1. **Email Metrics Table** (`trh_customerio_email_metrics`) — stores per-person aggregate counts of sent/opened/clicked/bounced/unsubscribed/complained emails with timestamps
2. **Webhook Incrementing** — `customerio-activity.processor.ts` upserts metrics on each webhook event (INSERT ON CONFLICT DO UPDATE to atomically increment counters)
3. **Sync Enrichment** — `customerio-sync.processor.ts` computes rates (open rate, click rate) and engagement score (0-100), then writes all 10 fields to both Customer.io profiles and Twenty CRM Person records
4. **Attribution Fallback** — `stape.service.ts` uses email clicks as 3rd-tier attribution source for leads with no web sessions or manual attribution
5. **ICP Scoring** — `icp-scoring.template.json` now includes email engagement data in the AI prompt
6. **Admin Dashboard** — `CustomerioDashboardPage.tsx` shows email engagement metric cards (sent, opened, open rate, click rate)

### Files created
| File | Purpose |
|---|---|
| `src/migrations/1710200000000-create-customerio-email-metrics.ts` | Migration for email metrics table |
| `src/integrations/customerio/entities/customerio-email-metrics.entity.ts` | TypeORM entity |

### Files modified
| File | Change |
|---|---|
| `src/app.module.ts` | Registered `CustomerioEmailMetricsEntity` |
| `src/integrations/customerio/customerio.module.ts` | Added entity to `TypeOrmModule.forFeature()` |
| `src/integrations/customerio/customerio-activity.processor.ts` | Added `upsertEmailMetrics()` with `DataSource` injection |
| `src/integrations/customerio/customerio.service.ts` | Expanded `CustomerioPersonData` with 10 email fields, updated `identifyPerson()` |
| `src/integrations/customerio/customerio-sync.processor.ts` | Added `getEmailEngagementStats()`, `writeEmailMetricsToTwenty()`, engagement score computation |
| `src/integrations/stape/stape.service.ts` | Added email as 3rd-tier attribution fallback, `DataSource` injection |
| `src/ai/templates/icp-scoring.template.json` | Email engagement in system prompt and user prompt template |
| `src/admin/admin-api.controller.ts` | Email metrics aggregate query in `/customerio/stats` |
| `admin-ui/src/pages/customerio/CustomerioDashboardPage.tsx` | Email engagement metric cards, fixed stats/activity data access bugs |
| `src/twenty-api/twenty-metadata.service.ts` | Added `fieldExists()` method for idempotent field provisioning |
| `src/twenty-api/twenty-schema-provisioner.service.ts` | Added `ensurePersonEmailEngagementFields()` — creates 10 fields on Person object at startup |

---

## 3. Complete File Inventory

### Source (`src/`)

#### Core
| File | Purpose |
|---|---|
| `main.ts` | NestJS bootstrap |
| `app.module.ts` | Root module — registers all entities, imports all modules |
| `config/env.config.ts` | Environment variable mapping |

#### Admin (`src/admin/`)
| File | Purpose |
|---|---|
| `admin.module.ts` | Admin module registration |
| `admin.controller.ts` | Serves static admin UI files |
| `admin-api.controller.ts` | All admin REST endpoints (`/admin/api/*`) |
| `admin-auth.guard.ts` | Auth guard for admin endpoints |
| `form-config.entity.ts` | Form configuration entity (`trh_form_configs`) |
| `form-config.service.ts` | Form CRUD service |
| `integration-config.entity.ts` | Integration config entity (`trh_integration_configs`) |
| `integration-config.module.ts` | Integration config module |
| `integration-config.service.ts` | Integration config CRUD + encrypted credentials |
| `job-queue.service.ts` | BullMQ queue management for admin UI |

#### AI Engine (`src/ai/`)
| File | Purpose |
|---|---|
| `ai.module.ts` | AI module registration |
| `ai-client.service.ts` | Anthropic Claude API client wrapper |
| `engine/context-assembler.service.ts` | Assembles CRM data into AI context (supports: relation, related_records, notes, activities) |
| `engine/enrichment-engine.service.ts` | Orchestrates the full AI enrichment pipeline |
| `engine/output-writer.service.ts` | Writes AI results back to CRM records |
| `engine/prompt-renderer.service.ts` | Renders templates with record data (`{{record.field}}`) |
| `engine/skill-assembler.service.ts` | Assembles multi-step AI skills |
| `skills/skill.entity.ts` | AI skill entity (`trh_ai_skills`) |
| `skills/skill.service.ts` | Skill CRUD service |
| `skills/skill.controller.ts` | Skill REST endpoints |
| `triggers/ai-enrichment.processor.ts` | BullMQ processor for AI enrichment jobs |
| `triggers/scheduled-trigger.service.ts` | Cron-based AI trigger scheduling |
| `triggers/trigger-listener.service.ts` | Event-based AI trigger listener |
| `usage-log/usage-log.entity.ts` | AI usage logging entity (`trh_ai_usage_log`) |
| `usage-log/usage-log.service.ts` | Usage log service |
| `workflow/workflow.entity.ts` | AI workflow entity (`trh_ai_workflows`) |
| `workflow/workflow-run.entity.ts` | Workflow run entity (`trh_ai_workflow_runs`) |
| `workflow/workflow.service.ts` | Workflow CRUD + execution |
| `workflow/workflow.controller.ts` | Workflow REST endpoints |
| `templates/icp-scoring.template.json` | ICP scoring AI template |
| `templates/deal-summary.template.json` | Deal summary AI template |
| `templates/ticket-sentiment.template.json` | Ticket sentiment AI template |

#### Integrations (`src/integrations/`)
| File | Purpose |
|---|---|
| `integration-registry.ts` | Static registry of all integrations (metadata, fields, types) |
| `integrations.module.ts` | Imports all integration sub-modules |

**Audit Log** (`audit-log/`)
| `audit-log.entity.ts` | Audit log entity (`trh_audit_log`) |
| `audit-log.service.ts` | Audit log service |

**Sync Status** (`sync-status/`)
| `sync-status.entity.ts` | Sync status entity (`trh_sync_status`) |
| `sync-status.service.ts` | Sync status tracking per integration |

**Customer.io** (`customerio/`)
| `customerio.module.ts` | Module registration |
| `customerio.service.ts` | Track API client (identify, track, suppress) |
| `customerio-lifecycle.service.ts` | Lifecycle event triggers (signup, activated, churned, etc.) |
| `customerio-webhook.controller.ts` | Webhook endpoint for CIO events |
| `customerio-activity.processor.ts` | Processes webhook events → Notes + email metrics |
| `customerio-sync.processor.ts` | Full sync: Twenty → CIO profiles + email metrics → CRM fields |
| `customerio-tracking-sync.processor.ts` | Syncs tracking sessions to CIO |
| `customerio-tracking-sync.service.ts` | Tracking sync logic |
| `entities/customerio-person-state.entity.ts` | Person sync state entity (`trh_customerio_person_state`) |
| `entities/customerio-email-metrics.entity.ts` | Email metrics entity (`trh_customerio_email_metrics`) |

**Stape sGTM** (`stape/`)
| `stape.module.ts` | Module registration |
| `stape.service.ts` | Attribution model (3-tier waterfall) + sGTM event forwarding |

**Stripe** (`stripe/`)
| `stripe.module.ts` | Module registration |
| `stripe.service.ts` | Stripe API client |
| `stripe.controller.ts` | Webhook endpoint |
| `stripe.processor.ts` | Webhook event processing |
| `stripe-enrichment.processor.ts` | Payment data enrichment to CRM |

**Fireflies** (`fireflies/`)
| `fireflies.module.ts` | Module registration |
| `fireflies.service.ts` | Fireflies GraphQL API client |
| `fireflies.controller.ts` | Manual sync trigger endpoint |
| `fireflies.processor.ts` | Transcript sync → Twenty meetingTranscript objects |

**Calendly** (`calendly/`)
| `calendly.module.ts` | Module registration |
| `calendly.service.ts` | Calendly API client |
| `calendly.controller.ts` | Webhook endpoint |
| `calendly.processor.ts` | Booking event processing |

**RB2B** (`rb2b/`)
| `rb2b.module.ts` | Module registration |
| `rb2b.service.ts` | Visitor identification logic |
| `rb2b.controller.ts` | Webhook endpoint |
| `rb2b.processor.ts` | Visitor → CRM person matching |

**Webflow** (`webflow/`)
| `webflow.module.ts` | Module registration |
| `webflow.service.ts` | Form submission processing |
| `webflow.controller.ts` | Webhook endpoint |
| `webflow.processor.ts` | Form data → CRM records |

**License DB** (`license-db/`)
| `license-db.module.ts` | Module registration |
| `license-db.service.ts` | Azure SQL Server connection + queries |
| `license-db.processor.ts` | License data sync to CRM |

**Company Linker** (`company-linker/`)
| `company-linker.module.ts` | Module registration |
| `company-linker.service.ts` | Auto-links persons to companies by email domain |

#### Tracking (`src/tracking/`)
| File | Purpose |
|---|---|
| `tracking.module.ts` | Tracking module registration |
| `tracking.controller.ts` | Tracking pixel/JS endpoints |
| `tracking.service.ts` | Event ingestion + session management |
| `tracking-stats.service.ts` | Aggregate tracking statistics |
| `identity-resolution.service.ts` | Maps anonymous visitors to known persons |
| `web-session-sync.service.ts` | Syncs sessions to Twenty webSession objects |
| `referrer-classifier.ts` | Classifies referrer URLs (organic, paid, social, email, direct, referral) |
| `utm-normalizer.ts` | Normalizes UTM parameters |
| `entities/tracking-event.entity.ts` | Tracking event entity |
| `entities/tracking-session.entity.ts` | Tracking session entity |
| `entities/tracking-visitor.entity.ts` | Tracking visitor entity |
| `entities/tracking-pageview.entity.ts` | Tracking pageview entity |

#### Twenty API (`src/twenty-api/`)
| File | Purpose |
|---|---|
| `twenty-api.module.ts` | Global module exporting all Twenty services |
| `twenty-api.service.ts` | REST CRUD client with rate limiting (40 req/60s) |
| `twenty-metadata.service.ts` | GraphQL `/metadata` API for schema management |
| `twenty-schema-provisioner.service.ts` | Idempotent schema provisioning on startup |

#### Health (`src/health/`)
| `health.module.ts` | Health check module |
| `health.controller.ts` | Health check endpoint |

#### Migrations (`src/migrations/`)
| Timestamp | Name |
|---|---|
| 1709500000000 | create-sidecar-tables |
| 1709600000000 | create-ai-and-form-tables |
| 1709700000000 | create-integration-configs |
| 1709800000000 | create-tracking-tables |
| 1709900000000 | add-session-twenty-sync-flag |
| 1710000000000 | add-session-customerio-sync-flag |
| 1710100000000 | create-customerio-person-state |
| 1710200000000 | create-customerio-email-metrics |

### Admin UI (`admin-ui/src/`)

#### Pages
| File | Purpose |
|---|---|
| `pages/DashboardPage.tsx` | Main admin dashboard |
| `pages/ai/AiUsagePage.tsx` | AI usage stats |
| `pages/ai/SkillsPage.tsx` | AI skills list |
| `pages/ai/SkillEditorPage.tsx` | Skill editor |
| `pages/ai/WorkflowsPage.tsx` | AI workflows list |
| `pages/ai/WorkflowEditorPage.tsx` | Workflow editor |
| `pages/ai/WorkflowRunsPage.tsx` | Workflow execution history |
| `pages/ai/WorkflowRunDetailPage.tsx` | Single run detail |
| `pages/audit/AuditLogPage.tsx` | Audit log viewer |
| `pages/customerio/CustomerioDashboardPage.tsx` | Customer.io stats + email engagement metrics |
| `pages/forms/FormsPage.tsx` | Form configurations |
| `pages/integrations/IntegrationsPage.tsx` | Integration list |
| `pages/integrations/IntegrationDetailPage.tsx` | Integration config/test |
| `pages/jobs/JobsPage.tsx` | BullMQ job queue viewer |
| `pages/tracking/TrackingDashboardPage.tsx` | Website tracking stats |
| `pages/tracking/VisitorDetailPage.tsx` | Individual visitor detail |

#### Shared Components
| File | Purpose |
|---|---|
| `components/layout/AdminShell.tsx` | App shell with sidebar |
| `components/layout/Header.tsx` | Top header |
| `components/layout/Sidebar.tsx` | Navigation sidebar |
| `components/shared/ConfirmDialog.tsx` | Confirmation modal |
| `components/shared/DataTable.tsx` | Generic data table |
| `components/shared/JsonViewer.tsx` | JSON display component |
| `components/shared/MetricCard.tsx` | KPI metric card |
| `components/shared/StatusBadge.tsx` | Status indicator badge |
| `components/shared/TimeAgo.tsx` | Relative time display |

#### Core
| File | Purpose |
|---|---|
| `App.tsx` | Router + layout |
| `main.tsx` | React entry point |
| `lib/api-client.ts` | API client (fetch wrapper) |
| `lib/auth.tsx` | Auth context + provider |

---

## 4. Data Flow: Email Engagement Pipeline

```
Customer.io Webhook Event (email_opened, email_clicked, etc.)
    │
    ▼
customerio-webhook.controller.ts
    │ Enqueues BullMQ job
    ▼
customerio-activity.processor.ts
    │
    ├──► Creates Note on Person record in Twenty CRM (human-readable)
    │
    └──► upsertEmailMetrics() ──► trh_customerio_email_metrics table
         (INSERT ON CONFLICT DO UPDATE — atomic increment)

    ... later, during scheduled sync ...

customerio-sync.processor.ts
    │
    ├──► getEmailEngagementStats(personId)
    │    Queries trh_customerio_email_metrics
    │    Computes: openRate, clickRate, engagementScore
    │
    ├──► identifyPerson() to Customer.io
    │    Sends all email metrics + rates to CIO profile
    │
    └──► writeEmailMetricsToTwenty(personId, stats)
         PATCH /rest/people/{id} with 10 fields:
         emailsSent, emailsOpened, emailsClicked, emailsBounced,
         emailsUnsubscribed, emailOpenRate, emailClickRate,
         lastEmailOpenedAt, lastEmailClickedAt, emailEngagementScore
              │
              ▼
         Twenty CRM Person record (available to AI context assembler)
              │
              ▼
         icp-scoring.template.json
         "Email engagement: {{record.emailsSent}} sent, {{record.emailsOpened}} opened..."
              │
              ▼
         AI ICP Score (Claude evaluates engagement as scoring factor)

    ... meanwhile, in attribution ...

stape.service.ts → getAttributionForPerson()
    │
    ├──► Tier 1: Check tracking sessions (UTM/click IDs)
    ├──► Tier 2: Check contact attributions
    ├──► Tier 3: Check trh_customerio_email_metrics (emails_clicked > 0?)
    │    Returns { source: 'email', medium: 'email', emailEngaged: true }
    └──► Tier 4: Empty fallback
```

---

## 5. Custom Twenty CRM Schema

### Objects (auto-provisioned by `TwentySchemaProvisionerService`)

**meetingTranscript**
| Field | Type | Description |
|---|---|---|
| meetingDate | DATE_TIME | When the meeting occurred |
| organizer | TEXT | Organizer email |
| attendees | TEXT | Comma-separated attendee emails |
| duration | NUMBER | Duration in seconds |
| transcriptUrl | TEXT | Link to Fireflies transcript |
| audioUrl | TEXT | Audio recording link |
| videoUrl | TEXT | Video recording link |
| firefliesTranscriptId | TEXT | Deduplication ID |

**meetingTranscriptTarget** (polymorphic join)
| Relation | Target |
|---|---|
| meetingTranscript | meetingTranscript (MANY_TO_ONE) |
| person | person (MANY_TO_ONE) |
| company | company (MANY_TO_ONE) |
| opportunity | opportunity (MANY_TO_ONE) |

**webSession**
| Field | Type | Description |
|---|---|---|
| sessionDate | DATE_TIME | Session start time |
| referrer | TEXT | Raw referrer URL |
| referrerType | TEXT | Classification (organic, paid, social, etc.) |
| utmSource | TEXT | UTM source |
| utmMedium | TEXT | UTM medium |
| utmCampaign | TEXT | UTM campaign |
| clickId | TEXT | Ad platform click ID |
| clickIdType | TEXT | Click ID platform |
| landingPage | TEXT | First page URL |
| pageviewCount | NUMBER | Pages viewed |
| sidecarSessionId | TEXT | Internal session ID |
| person | RELATION | Link to person (MANY_TO_ONE) |

### Person Fields (email engagement — 10 fields)
| Field | Type | Description |
|---|---|---|
| emailsSent | NUMBER | Total emails sent via Customer.io |
| emailsOpened | NUMBER | Total emails opened |
| emailsClicked | NUMBER | Total email links clicked |
| emailsBounced | NUMBER | Total bounced emails |
| emailsUnsubscribed | NUMBER | Total unsubscribes |
| emailOpenRate | NUMBER | Open rate (0-1 decimal) |
| emailClickRate | NUMBER | Click rate (0-1 decimal) |
| lastEmailOpenedAt | DATE_TIME | Last open timestamp |
| lastEmailClickedAt | DATE_TIME | Last click timestamp |
| emailEngagementScore | NUMBER | Computed score (0-100) |

---

## 6. Engagement Score Formula

```
openScore  = Math.min(emailsOpened / 10, 1) * 30     // 0-30 points (capped at 10 opens)
clickScore = Math.min(emailsClicked / 5, 1) * 50     // 0-50 points (capped at 5 clicks)
recencyScore =
  lastClickedAt within 30 days ? 20 :                 // 20 points for recent click
  lastOpenedAt within 30 days ? 10 :                  // 10 points for recent open
  0                                                    // 0 points if stale

engagementScore = Math.round(openScore + clickScore + recencyScore)  // 0-100
```

---

## 7. Key Patterns & Gotchas

1. **Rate Limiting**: `TwentyApiService` limits to 40 requests per 60 seconds (Twenty's limit is 100/60s). All REST calls go through this bottleneck.

2. **Idempotent Schema Provisioning**: `TwentySchemaProvisionerService` runs at startup. Uses `findObjectByName()` and `fieldExists()` to skip already-created objects/fields. Safe to restart without duplication.

3. **Context Assembler Limitation**: `context-assembler.service.ts` only supports `relation`, `related_records`, `notes`, `activities` as data source types. It cannot run raw SQL. Any data needed by AI templates must be pre-computed and written to CRM record fields.

4. **Metrics Upsert Pattern**: Email metrics use `INSERT ON CONFLICT DO UPDATE` for atomic increments. The `GREATEST()` function ensures timestamps only move forward.

5. **Customer.io Stats Bug (fixed)**: The admin dashboard was accessing `statsData?.stats` and `statsData?.syncHealth` but the backend returns a flat object. Fixed to use `statsData` directly and `stats.lastSyncStatus`.

6. **Admin UI Build**: Must run `cd admin-ui && npm run build` before Docker build. Output goes to `src/admin/static/` which is served by `admin.controller.ts`.

7. **Docker Compose Location**: The docker-compose.yml is in `packages/twenty-docker/`, not the repo root.

---

## 8. Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (same DB as Twenty) |
| `REDIS_URL` | Yes | Redis for BullMQ job queues |
| `TWENTY_API_URL` | Yes | Twenty CRM API URL (internal: `http://server:3000`) |
| `TWENTY_API_KEY` | Yes | Twenty CRM API key |
| `APP_SECRET` | Yes | Encryption key for stored integration credentials |
| `STRIPE_SECRET_KEY` | No | Stripe API secret key |
| `STRIPE_WEBHOOK_SECRET` | No | Stripe webhook signing secret |
| `FIREFLIES_API_KEY` | No | Fireflies.ai API key |
| `CUSTOMERIO_SITE_ID` | No | Customer.io Site ID |
| `CUSTOMERIO_API_KEY` | No | Customer.io Tracking API Key |
| `STAPE_SGTM_DOMAIN` | No | Stape server-side GTM domain |
| `ANTHROPIC_API_KEY` | No | Anthropic Claude API key for AI enrichment |
| `GTM_CONTAINER_ID` | No | Google Tag Manager container ID |
| `LICENSE_DB_SERVER` | No | Azure SQL Server hostname |
| `LICENSE_DB_PORT` | No | SQL Server port (default: 1433) |
| `LICENSE_DB_DATABASE` | No | SQL Server database name |
| `LICENSE_DB_USER` | No | SQL Server username |
| `LICENSE_DB_PASSWORD` | No | SQL Server password |
| `LICENSE_SYNC_INTERVAL_MS` | No | License sync interval (default: 900000 = 15min) |

---

## 9. Deployment

```bash
# 1. Build admin UI (if UI changes were made)
cd packages/trh-sidecar/admin-ui && npm run build

# 2. Build Docker image
cd packages/twenty-docker && docker compose build trh-sidecar

# 3. Restart container
cd packages/twenty-docker && docker compose up -d trh-sidecar

# 4. Verify startup
docker logs twenty-trh-sidecar-1 --since 2m -f
# Look for: "Nest application successfully started"
# Look for: "Person email engagement fields: X created, Y already existed"
```

Startup sequence:
1. TypeORM runs migrations (creates `trh_*` tables if missing)
2. `TwentySchemaProvisionerService.onModuleInit()` provisions custom objects + fields
3. NestJS starts HTTP server on port 3001
4. BullMQ processors begin listening for jobs

---

## 10. Integration Quick Reference

| Integration | Type | Webhook Path | Syncable | Key Files |
|---|---|---|---|---|
| Stripe | api-key | `/webhooks/stripe` | Yes | `stripe/stripe.processor.ts`, `stripe-enrichment.processor.ts` |
| Fireflies | api-key | — | Yes | `fireflies/fireflies.processor.ts` |
| Customer.io | api-key | `/webhooks/customerio` | Yes | `customerio/customerio-sync.processor.ts`, `customerio-activity.processor.ts` |
| Stape sGTM | api-key | — | No | `stape/stape.service.ts` |
| License DB | database | — | Yes | `license-db/license-db.processor.ts` |
| RB2B | webhook-only | `/webhooks/rb2b` | Yes | `rb2b/rb2b.processor.ts` |
| Webflow | webhook-only | `/webhooks/webflow` | Yes | `webflow/webflow.processor.ts` |
| Calendly | api-key | `/webhooks/calendly` | Yes | `calendly/calendly.processor.ts` |
| AI Enrichment | api-key | — | Yes | `ai/triggers/ai-enrichment.processor.ts` |
| GTM Tracking | script-config | — | No | `tracking/tracking.controller.ts` |
