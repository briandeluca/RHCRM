import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchWorkflowRuns } from '@/lib/api-client';
import { DataTable } from '@/components/shared/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { TimeAgo } from '@/components/shared/TimeAgo';

interface WorkflowRun {
  id: string;
  entityId: string;
  trigger: string;
  status: string;
  durationMs: number;
  tokensUsed: number;
  cost: number;
  timestamp: string;
}

interface WorkflowRunsResponse {
  data: WorkflowRun[];
  total: number;
}

export function WorkflowRunsPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [page, setPage] = useState(0);
  const pageSize = 50;

  if (!id) {
    return <div className="text-red-800">Workflow ID is required</div>;
  }

  const { data, isLoading, error } = useQuery({
    queryKey: ['workflowRuns', id, page],
    queryFn: () => fetchWorkflowRuns(id, page, pageSize) as Promise<WorkflowRunsResponse>,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading runs...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load workflow runs. Please try again.
      </div>
    );
  }

  const runs = data?.data || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / pageSize);
  const hasNextPage = page < totalPages - 1;
  const hasPrevPage = page > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <button
          onClick={() => navigate(`/ai/workflows/${id}`)}
          className="flex items-center gap-1 text-blue-600 hover:text-blue-700 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Workflow
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-900">Workflow Runs</h1>
        <p className="mt-1 text-gray-600">
          Showing {Math.min((page + 1) * pageSize, total)} of {total} runs
        </p>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <DataTable<WorkflowRun>
          columns={[
            {
              key: 'id',
              label: 'Run ID',
              render: (item) => (
                <span className="font-mono text-sm text-gray-900">
                  {item.id.substring(0, 8)}...
                </span>
              ),
            },
            {
              key: 'entityId',
              label: 'Entity ID',
              render: (item) => (<span className="text-gray-900">{item.entityId}</span>),
            },
            {
              key: 'trigger',
              label: 'Trigger',
              render: (item) => (
                <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800">
                  {item.trigger}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              render: (item) => (<StatusBadge status={item.status} size="sm" />),
            },
            {
              key: 'durationMs',
              label: 'Duration',
              render: (item) => (<span className="text-gray-900">{item.durationMs}ms</span>),
            },
            {
              key: 'tokensUsed',
              label: 'Tokens',
              render: (item) => (
                <span className="text-gray-900">{item.tokensUsed.toLocaleString()}</span>
              ),
            },
            {
              key: 'cost',
              label: 'Cost',
              render: (item) => (<span className="text-gray-900">${item.cost.toFixed(4)}</span>),
            },
            {
              key: 'timestamp',
              label: 'Time',
              render: (item) => (<TimeAgo date={item.timestamp} />),
            },
          ]}
          data={runs}
          onRowClick={(item) => navigate(`/ai/workflows/${id}/runs/${item.id}`)}
          emptyMessage="No runs found"
        />
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-center gap-4">
        <button
          onClick={() => setPage(Math.max(0, page - 1))}
          disabled={!hasPrevPage}
          className="flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="h-4 w-4" />
          Previous
        </button>

        <div className="text-sm text-gray-600">
          Page {page + 1} of {totalPages}
        </div>

        <button
          onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
          disabled={!hasNextPage}
          className="flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
