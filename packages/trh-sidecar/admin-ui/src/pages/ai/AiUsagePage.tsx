import { useQuery } from '@tanstack/react-query';
import { fetchAiUsage } from '@/lib/api-client';
import { MetricCard } from '@/components/shared/MetricCard';
import { DataTable } from '@/components/shared/DataTable';

interface WorkflowUsage {
  workflowId: string;
  workflowName: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

interface ModelUsage {
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

interface AiUsageData {
  totalCalls: number;
  successfulCalls: number;
  failedCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  avgDurationMs: number;
  byWorkflow: WorkflowUsage[];
  byModel: ModelUsage[];
}

export function AiUsagePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['aiUsage'],
    queryFn: fetchAiUsage as () => Promise<AiUsageData>,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading usage data...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load usage data. Please try again.
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-gray-500">No usage data available</div>
    );
  }

  const {
    totalCalls = 0,
    successfulCalls = 0,
    failedCalls = 0,
    totalInputTokens = 0,
    totalOutputTokens = 0,
    totalCostUsd = 0,
    avgDurationMs = 0,
    byWorkflow = [],
    byModel = [],
  } = data;

  const totalTokens = totalInputTokens + totalOutputTokens;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">AI Usage</h1>
        <p className="mt-1 text-gray-600">Monitor AI workflow usage and costs</p>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <MetricCard
          label="Total Calls"
          value={totalCalls.toLocaleString()}
          color="blue"
        />
        <MetricCard
          label="Success / Failed"
          value={`${successfulCalls} / ${failedCalls}`}
          color="green"
        />
        <MetricCard
          label="Total Tokens"
          value={totalTokens.toLocaleString()}
          color="yellow"
        />
        <MetricCard
          label="Total Cost"
          value={`$${totalCostUsd.toFixed(4)}`}
          color="red"
        />
      </div>

      {/* Avg Duration */}
      {avgDurationMs > 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <span className="text-sm text-gray-600">Average Duration: </span>
          <span className="font-medium text-gray-900">{avgDurationMs}ms</span>
        </div>
      )}

      {/* Usage by Workflow */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Usage by Workflow</h2>
        <DataTable<WorkflowUsage>
          columns={[
            {
              key: 'workflowName',
              label: 'Workflow',
              render: (item) => (
                <span className="font-medium text-gray-900">{item.workflowName}</span>
              ),
            },
            {
              key: 'calls',
              label: 'Calls',
              render: (item) => (<span className="text-gray-900">{item.calls.toLocaleString()}</span>),
            },
            {
              key: 'inputTokens',
              label: 'Input Tokens',
              render: (item) => (
                <span className="text-gray-900">{item.inputTokens.toLocaleString()}</span>
              ),
            },
            {
              key: 'outputTokens',
              label: 'Output Tokens',
              render: (item) => (
                <span className="text-gray-900">{item.outputTokens.toLocaleString()}</span>
              ),
            },
            {
              key: 'costUsd',
              label: 'Cost',
              render: (item) => (<span className="text-gray-900">${item.costUsd.toFixed(4)}</span>),
            },
          ]}
          data={byWorkflow}
          emptyMessage="No workflow usage data"
        />
      </div>

      {/* Usage by Model */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Usage by Model</h2>
        <DataTable<ModelUsage>
          columns={[
            {
              key: 'model',
              label: 'Model',
              render: (item) => (
                <span className="font-medium text-gray-900">{item.model}</span>
              ),
            },
            {
              key: 'calls',
              label: 'Calls',
              render: (item) => (<span className="text-gray-900">{item.calls.toLocaleString()}</span>),
            },
            {
              key: 'inputTokens',
              label: 'Input Tokens',
              render: (item) => (
                <span className="text-gray-900">{item.inputTokens.toLocaleString()}</span>
              ),
            },
            {
              key: 'outputTokens',
              label: 'Output Tokens',
              render: (item) => (
                <span className="text-gray-900">{item.outputTokens.toLocaleString()}</span>
              ),
            },
            {
              key: 'costUsd',
              label: 'Cost',
              render: (item) => (<span className="text-gray-900">${item.costUsd.toFixed(4)}</span>),
            },
          ]}
          data={byModel}
          emptyMessage="No model usage data"
        />
      </div>
    </div>
  );
}
