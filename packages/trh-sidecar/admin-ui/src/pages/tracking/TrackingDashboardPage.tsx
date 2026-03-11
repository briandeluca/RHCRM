import { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { fetchTrackingStats, fetchTrackingSessions } from '@/lib/api-client';
import { MetricCard } from '@/components/shared/MetricCard';
import { DataTable } from '@/components/shared/DataTable';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { Copy, Check, Code } from 'lucide-react';

type Range = '7d' | '30d' | '90d';

interface TopSource {
  referrerType: string;
  utmSource: string | null;
  count: number;
}

interface SessionRow {
  sessionId: string;
  visitorId: string;
  personId: string | null;
  startedAt: string;
  referrerType: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  clickIdType: string | null;
  pageviewCount: number;
  landingPage: string | null;
}

const RANGE_OPTIONS: { label: string; value: Range }[] = [
  { label: '7 days', value: '7d' },
  { label: '30 days', value: '30d' },
  { label: '90 days', value: '90d' },
];

function truncate(str: string | null | undefined, len: number): string {
  if (!str) return '—';
  return str.length > len ? str.slice(0, len) + '...' : str;
}

function TrackingPixelSnippet() {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // Derive the script URL from the current admin panel origin
  const origin = window.location.origin;
  const snippet = `<script src="${origin}/api/tracking/trh.js" defer></script>`;

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(snippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [snippet]);

  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-6 py-4 text-left"
      >
        <div className="flex items-center gap-2">
          <Code className="h-5 w-5 text-gray-500" />
          <span className="text-sm font-semibold text-gray-900">Tracking Pixel</span>
          <span className="text-xs text-gray-500">— paste into your site&apos;s {'<head>'}</span>
        </div>
        <span className="text-xs text-gray-400">{expanded ? 'Hide' : 'Show'}</span>
      </button>

      {expanded && (
        <div className="border-t px-6 pb-5 pt-4">
          <p className="mb-3 text-xs text-gray-500">
            Add this script tag to every page where you want to track visitors, sessions, and attribution.
            It automatically captures UTM parameters, click IDs, referrers, and pageviews.
          </p>
          <div className="relative">
            <pre className="overflow-x-auto rounded-md bg-gray-900 px-4 py-3 text-sm text-green-400">
              {snippet}
            </pre>
            <button
              onClick={handleCopy}
              className="absolute right-2 top-2 rounded-md bg-gray-700 p-1.5 text-gray-300 transition-colors hover:bg-gray-600 hover:text-white"
              title="Copy to clipboard"
            >
              {copied ? <Check className="h-4 w-4 text-green-400" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          {copied && (
            <p className="mt-1.5 text-xs text-green-600">Copied to clipboard</p>
          )}
        </div>
      )}
    </div>
  );
}

export function TrackingDashboardPage() {
  const navigate = useNavigate();
  const [range, setRange] = useState<Range>('30d');
  const [page, setPage] = useState(0);
  const limit = 50;

  const { data: statsData, isLoading: statsLoading } = useQuery({
    queryKey: ['tracking-stats', range],
    queryFn: () => fetchTrackingStats(range),
  });

  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: ['tracking-sessions', range, page],
    queryFn: () => fetchTrackingSessions(range, page, limit),
  });

  const stats = statsData?.stats;
  const topSources: TopSource[] = statsData?.topSources || [];
  const sessions: SessionRow[] = sessionsData?.sessions || [];
  const totalSessions = sessionsData?.total || 0;
  const totalPages = Math.ceil(totalSessions / limit);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Tracking</h1>
          <p className="mt-1 text-gray-600">Visitor sessions, attribution, and pageviews</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => { setRange(opt.value); setPage(0); }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                range === opt.value
                  ? 'bg-gray-900 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tracking Pixel Snippet */}
      <TrackingPixelSnippet />

      {/* Metrics */}
      {statsLoading ? (
        <div className="text-gray-500">Loading stats...</div>
      ) : stats ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <MetricCard label="Total Visitors" value={stats.totalVisitors} color="blue" />
          <MetricCard
            label="Identified"
            value={stats.identifiedVisitors}
            subtitle={stats.totalVisitors > 0
              ? `${Math.round((stats.identifiedVisitors / stats.totalVisitors) * 100)}% of visitors`
              : undefined}
            color="green"
          />
          <MetricCard label="Anonymous" value={stats.anonymousVisitors} color="gray" />
          <MetricCard
            label="Total Sessions"
            value={stats.totalSessions}
            subtitle={`${stats.totalPageviews} pageviews`}
            color="blue"
          />
        </div>
      ) : null}

      {/* Top Sources */}
      {topSources.length > 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Top Sources</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-gray-600">
                  <th className="pb-2 font-medium">Type</th>
                  <th className="pb-2 font-medium">Source</th>
                  <th className="pb-2 text-right font-medium">Sessions</th>
                </tr>
              </thead>
              <tbody>
                {topSources.map((s, i) => (
                  <tr key={i} className="border-b last:border-b-0">
                    <td className="py-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                        s.referrerType === 'paid' ? 'bg-purple-100 text-purple-800' :
                        s.referrerType === 'organic' ? 'bg-green-100 text-green-800' :
                        s.referrerType === 'social' ? 'bg-blue-100 text-blue-800' :
                        s.referrerType === 'email' ? 'bg-yellow-100 text-yellow-800' :
                        s.referrerType === 'direct' ? 'bg-gray-100 text-gray-800' :
                        'bg-orange-100 text-orange-800'
                      }`}>
                        {s.referrerType}
                      </span>
                    </td>
                    <td className="py-2 text-gray-900">{s.utmSource || '—'}</td>
                    <td className="py-2 text-right font-medium text-gray-900">{s.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Sessions */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Recent Sessions
          {totalSessions > 0 && (
            <span className="ml-2 text-sm font-normal text-gray-500">({totalSessions} total)</span>
          )}
        </h2>

        {sessionsLoading ? (
          <div className="py-8 text-center text-gray-500">Loading sessions...</div>
        ) : (
          <>
            <DataTable<SessionRow>
              columns={[
                {
                  key: 'visitorId',
                  label: 'Visitor',
                  render: (s) => (
                    <span className="font-mono text-xs">{truncate(s.visitorId, 12)}</span>
                  ),
                },
                {
                  key: 'personId',
                  label: 'Status',
                  render: (s) => (
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                      s.personId
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-600'
                    }`}>
                      {s.personId ? 'Identified' : 'Anonymous'}
                    </span>
                  ),
                },
                {
                  key: 'utmSource',
                  label: 'Source',
                  render: (s) => s.utmSource || '—',
                },
                {
                  key: 'utmMedium',
                  label: 'Medium',
                  render: (s) => s.utmMedium || '—',
                },
                {
                  key: 'clickIdType',
                  label: 'Click ID',
                  render: (s) => s.clickIdType ? (
                    <span className="inline-block rounded bg-purple-50 px-1.5 py-0.5 text-xs font-medium text-purple-700">
                      {s.clickIdType}
                    </span>
                  ) : '—',
                },
                {
                  key: 'pageviewCount',
                  label: 'Pages',
                },
                {
                  key: 'landingPage',
                  label: 'Landing Page',
                  render: (s) => (
                    <span className="text-xs text-gray-600" title={s.landingPage || ''}>
                      {truncate(s.landingPage, 30)}
                    </span>
                  ),
                },
                {
                  key: 'startedAt',
                  label: 'Started',
                  render: (s) => <TimeAgo date={s.startedAt} />,
                },
              ]}
              data={sessions}
              onRowClick={(s) => navigate(`/tracking/visitors/${s.visitorId}`)}
              emptyMessage="No sessions found in this time range"
            />

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between">
                <button
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-sm text-gray-600">
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
