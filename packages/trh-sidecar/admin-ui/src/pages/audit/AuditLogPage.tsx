import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { fetchAuditLog } from '@/lib/api-client';
import { DataTable } from '@/components/shared/DataTable';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { JsonViewer } from '@/components/shared/JsonViewer';

interface AuditEntry {
  id: string;
  timestamp: string;
  source: string;
  action: string;
  entityType: string;
  entityId: string;
  changes?: Record<string, unknown>;
}

interface AuditLogResponse {
  data: AuditEntry[];
  total: number;
}

const SOURCES = [
  'all',
  'stripe',
  'license-db',
  'rb2b',
  'calendly',
  'fireflies',
  'webflow-form',
  'customerio',
  'stape',
  'ai-enrichment',
];

const ENTITY_TYPES = [
  'all',
  'person',
  'company',
  'opportunity',
  'ticket',
  'note',
  'contactAttribution',
];

const ACTIONS = ['all', 'create', 'update', 'delete'];

function SourceBadge({ source }: { source: string }) {
  const colorMap: Record<string, string> = {
    stripe: 'bg-purple-100 text-purple-800',
    'license-db': 'bg-blue-100 text-blue-800',
    rb2b: 'bg-green-100 text-green-800',
    calendly: 'bg-orange-100 text-orange-800',
    fireflies: 'bg-pink-100 text-pink-800',
    'webflow-form': 'bg-cyan-100 text-cyan-800',
    customerio: 'bg-indigo-100 text-indigo-800',
    stape: 'bg-yellow-100 text-yellow-800',
    'ai-enrichment': 'bg-green-100 text-green-800',
  };

  const classes = colorMap[source] || 'bg-gray-100 text-gray-800';

  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${classes}`}>
      {source}
    </span>
  );
}

export function AuditLogPage() {
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(50);
  const [source, setSource] = useState('all');
  const [entityType, setEntityType] = useState('all');
  const [action, setAction] = useState('all');
  const [entityId, setEntityId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);

  const queryParams: Record<string, string | number> = {
    page,
    limit,
  };

  if (source !== 'all') queryParams.source = source;
  if (entityType !== 'all') queryParams.entityType = entityType;
  if (action !== 'all') queryParams.action = action;
  if (entityId) queryParams.entityId = entityId;
  if (fromDate) queryParams.fromDate = fromDate;
  if (toDate) queryParams.toDate = toDate;

  const { data: auditData, isLoading, error } = useQuery({
    queryKey: ['auditLog', queryParams],
    queryFn: () => fetchAuditLog(queryParams) as Promise<AuditLogResponse>,
  });

  const entries = auditData?.data || [];
  const total = auditData?.total || 0;
  const totalPages = Math.ceil(total / limit);

  const handleApplyFilters = () => {
    setPage(0);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Audit Log</h1>
        <p className="mt-1 text-gray-600">Track system changes and activities</p>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Filters</h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="block text-sm font-medium text-gray-700">Source</label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            >
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All Sources' : s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Entity Type</label>
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            >
              {ENTITY_TYPES.map((et) => (
                <option key={et} value={et}>
                  {et === 'all' ? 'All Types' : et}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Action</label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            >
              {ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a === 'all' ? 'All Actions' : a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Entity ID</label>
            <input
              type="text"
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              placeholder="Search..."
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <button
            onClick={handleApplyFilters}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
          >
            Apply Filters
          </button>

          <button
            disabled
            title="Coming soon"
            className="inline-flex items-center gap-2 rounded-lg bg-gray-200 px-4 py-2 text-sm font-medium text-gray-700 cursor-not-allowed"
          >
            <Download className="h-4 w-4" />
            Download CSV
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-8">
          <span className="text-gray-500">Loading audit log...</span>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          Failed to load audit log. Please try again.
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-500">
          No audit log entries found
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
            <DataTable<AuditEntry>
              columns={[
                {
                  key: 'timestamp',
                  label: 'Timestamp',
                  render: (item) => (
                    <TimeAgo date={item.timestamp} />
                  ),
                },
                {
                  key: 'source',
                  label: 'Source',
                  render: (item) => (
                    <SourceBadge source={item.source} />
                  ),
                },
                {
                  key: 'action',
                  label: 'Action',
                  render: (item) => (
                    <span className="font-medium text-gray-900 capitalize">{item.action}</span>
                  ),
                },
                {
                  key: 'entityType',
                  label: 'Entity Type',
                  render: (item) => (
                    <span className="text-sm text-gray-600">{item.entityType}</span>
                  ),
                },
                {
                  key: 'entityId',
                  label: 'Entity ID',
                  render: (item) => (
                    <span className="font-mono text-xs text-gray-600">
                      {item.entityId.substring(0, 12)}
                      {item.entityId.length > 12 ? '...' : ''}
                    </span>
                  ),
                },
                {
                  key: 'changes',
                  label: 'Changes',
                  render: (item) => {
                    const changesStr = item.changes ? JSON.stringify(item.changes).substring(0, 40) : '—';
                    return (
                      <span className="text-xs text-gray-600">
                        {changesStr}
                        {changesStr.length === 40 ? '...' : ''}
                      </span>
                    );
                  },
                },
              ]}
              data={entries}
              onRowClick={(item) =>
                setExpandedEntryId(expandedEntryId === item.id ? null : item.id)
              }
              emptyMessage="No entries found"
            />

            {entries.map((entry) => {
              if (expandedEntryId !== entry.id) return null;

              return (
                <div key={entry.id} className="bg-gray-50 px-6 py-4 border-t">
                  <div className="space-y-4">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900 mb-2">Changes</h4>
                      {entry.changes ? (
                        <JsonViewer data={entry.changes} />
                      ) : (
                        <div className="text-sm text-gray-600">No changes recorded</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              Page {page + 1} of {totalPages} ({total} total)
            </div>
            <div className="flex items-center gap-4">
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(parseInt(e.target.value));
                  setPage(0);
                }}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900"
              >
                <option value={10}>10 per page</option>
                <option value={25}>25 per page</option>
                <option value={50}>50 per page</option>
                <option value={100}>100 per page</option>
              </select>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(Math.max(0, page - 1))}
                  disabled={page === 0}
                  className="p-2 text-gray-700 hover:bg-gray-100 disabled:text-gray-400 rounded-lg transition-colors"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                  disabled={page >= totalPages - 1}
                  className="p-2 text-gray-700 hover:bg-gray-100 disabled:text-gray-400 rounded-lg transition-colors"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
