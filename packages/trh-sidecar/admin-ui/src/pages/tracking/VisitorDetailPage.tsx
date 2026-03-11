import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchVisitorDetail } from '@/lib/api-client';
import { DataTable } from '@/components/shared/DataTable';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { ArrowLeft } from 'lucide-react';

interface SessionRow {
  sessionId: string;
  startedAt: string;
  lastActivityAt: string;
  referrerType: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  clickId: string | null;
  clickIdType: string | null;
  pageviewCount: number;
  landingPage: string | null;
}

interface Pageview {
  sessionId: string;
  url: string;
  path: string | null;
  title: string | null;
  createdAt: string;
}

function truncate(str: string | null | undefined, len: number): string {
  if (!str) return '—';
  return str.length > len ? str.slice(0, len) + '...' : str;
}

export function VisitorDetailPage() {
  const { visitorId } = useParams<{ visitorId: string }>();
  const navigate = useNavigate();
  const [expandedSession, setExpandedSession] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['visitor-detail', visitorId],
    queryFn: () => fetchVisitorDetail(visitorId!),
    enabled: !!visitorId,
  });

  if (isLoading) {
    return <div className="p-8 text-gray-500">Loading visitor...</div>;
  }

  if (error || !data || data.error) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => navigate('/tracking')}
          className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Tracking
        </button>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          Visitor not found.
        </div>
      </div>
    );
  }

  const sessions: SessionRow[] = data.sessions || [];
  const pageviews: Pageview[] = data.pageviews || [];

  const sessionPageviews = expandedSession
    ? pageviews.filter((p) => p.sessionId === expandedSession)
    : [];

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate('/tracking')}
        className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Tracking
      </button>

      {/* Visitor Summary */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h1 className="text-2xl font-bold text-gray-900">
          Visitor <span className="font-mono text-lg">{truncate(data.visitorId, 20)}</span>
        </h1>

        <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <div>
            <div className="text-xs font-medium uppercase text-gray-500">Status</div>
            <div className="mt-1">
              <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                data.personId
                  ? 'bg-green-100 text-green-800'
                  : 'bg-gray-100 text-gray-600'
              }`}>
                {data.personId ? 'Identified' : 'Anonymous'}
              </span>
            </div>
          </div>
          {data.personId && (
            <div>
              <div className="text-xs font-medium uppercase text-gray-500">Person ID</div>
              <div className="mt-1 font-mono text-sm text-gray-900">{truncate(data.personId, 16)}</div>
            </div>
          )}
          <div>
            <div className="text-xs font-medium uppercase text-gray-500">First Seen</div>
            <div className="mt-1 text-sm text-gray-900"><TimeAgo date={data.firstSeenAt} /></div>
          </div>
          <div>
            <div className="text-xs font-medium uppercase text-gray-500">Last Seen</div>
            <div className="mt-1 text-sm text-gray-900"><TimeAgo date={data.lastSeenAt} /></div>
          </div>
        </div>

        {(data.firstUtmSource || data.firstUtmMedium || data.firstUtmCampaign || data.firstLandingPage) && (
          <div className="mt-4 border-t pt-4">
            <div className="text-xs font-medium uppercase text-gray-500">First Touch Attribution</div>
            <div className="mt-2 flex flex-wrap gap-4 text-sm">
              {data.firstUtmSource && (
                <div><span className="text-gray-500">Source:</span> {data.firstUtmSource}</div>
              )}
              {data.firstUtmMedium && (
                <div><span className="text-gray-500">Medium:</span> {data.firstUtmMedium}</div>
              )}
              {data.firstUtmCampaign && (
                <div><span className="text-gray-500">Campaign:</span> {data.firstUtmCampaign}</div>
              )}
              {data.firstLandingPage && (
                <div><span className="text-gray-500">Landing:</span> {truncate(data.firstLandingPage, 50)}</div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sessions */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Sessions ({sessions.length})
        </h2>
        <DataTable<SessionRow>
          columns={[
            {
              key: 'sessionId',
              label: 'Session',
              render: (s) => (
                <span className="font-mono text-xs">{truncate(s.sessionId, 12)}</span>
              ),
            },
            {
              key: 'startedAt',
              label: 'Started',
              render: (s) => <TimeAgo date={s.startedAt} />,
            },
            {
              key: 'referrerType',
              label: 'Type',
              render: (s) => s.referrerType || '—',
            },
            {
              key: 'utmSource',
              label: 'Source / Medium',
              render: (s) => {
                const parts = [s.utmSource, s.utmMedium].filter(Boolean);
                return parts.length > 0 ? parts.join(' / ') : '—';
              },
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
                <span className="text-xs" title={s.landingPage || ''}>
                  {truncate(s.landingPage, 30)}
                </span>
              ),
            },
          ]}
          data={sessions}
          onRowClick={(s) =>
            setExpandedSession(expandedSession === s.sessionId ? null : s.sessionId)
          }
          emptyMessage="No sessions found"
        />
      </div>

      {/* Pageviews for expanded session */}
      {expandedSession && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">
            Pageviews — Session <span className="font-mono text-sm">{truncate(expandedSession, 12)}</span>
          </h2>
          {sessionPageviews.length === 0 ? (
            <div className="py-4 text-center text-gray-500">No pageviews recorded</div>
          ) : (
            <div className="space-y-2">
              {sessionPageviews.map((pv, i) => (
                <div key={i} className="flex items-start gap-4 rounded bg-white px-4 py-3">
                  <div className="min-w-fit text-xs text-gray-500">
                    <TimeAgo date={pv.createdAt} />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-medium text-gray-900">
                      {pv.title || pv.path || pv.url}
                    </div>
                    <div className="text-xs text-gray-500">{pv.path || pv.url}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
