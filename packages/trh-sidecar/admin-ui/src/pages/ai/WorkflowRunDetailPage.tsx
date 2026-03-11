import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { JsonViewer } from '@/components/shared/JsonViewer';
import { ChevronLeft } from 'lucide-react';

type RunDetail = {
  id: string;
  workflowId: string;
  workflowName: string;
  entityType: string;
  entityId: string;
  triggerType: string;
  status: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCost: number;
  model: string;
  skillsLoaded: string[];
  context: Record<string, unknown>;
  systemPrompt: string;
  userPrompt: string;
  llmResponse: string;
  parsedOutput: Record<string, unknown>;
  fieldsWritten: Record<string, unknown>;
  error: string | null;
  createdAt: string;
};

function fetchRunDetail(workflowId: string, runId: string): Promise<RunDetail> {
  return api.get(`/../../api/ai/workflows/${workflowId}/runs/${runId}`).then((r) => r.data);
}

export function WorkflowRunDetailPage() {
  const { workflowId, runId } = useParams<{ workflowId: string; runId: string }>();

  const { data: run, isLoading, error } = useQuery({
    queryKey: ['workflow-run', workflowId, runId],
    queryFn: () => fetchRunDetail(workflowId!, runId!),
    enabled: !!workflowId && !!runId,
  });

  if (isLoading) {
    return <div className="text-gray-500">Loading run details...</div>;
  }

  if (error || !run) {
    return <div className="text-red-600">Failed to load run details.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/ai/workflows/${workflowId}/runs`}
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
        >
          <ChevronLeft className="h-4 w-4" />
          Back to Runs
        </Link>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Run Detail</h1>
          <p className="mt-1 text-sm text-gray-500">
            {run.workflowName} &middot; {run.entityType}/{run.entityId}
          </p>
        </div>
        <StatusBadge status={run.status} />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <InfoCard label="Duration" value={`${run.durationMs}ms`} />
        <InfoCard label="Model" value={run.model} />
        <InfoCard label="Tokens" value={`${run.totalTokens} (${run.inputTokens}in / ${run.outputTokens}out)`} />
        <InfoCard label="Cost" value={`$${run.estimatedCost.toFixed(4)}`} />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <InfoCard label="Trigger" value={run.triggerType} />
        <InfoCard label="Run ID" value={run.id.slice(0, 8)} />
        <InfoCard label="Timestamp" value={<TimeAgo date={run.createdAt} />} />
      </div>

      {run.error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-4">
          <h3 className="text-sm font-medium text-red-800">Error</h3>
          <pre className="mt-2 whitespace-pre-wrap text-sm text-red-700">{run.error}</pre>
        </div>
      )}

      <Section title="Skills Loaded">
        {run.skillsLoaded?.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {run.skillsLoaded.map((skill) => (
              <span
                key={skill}
                className="rounded-full bg-purple-100 px-3 py-1 text-xs font-medium text-purple-800"
              >
                {skill}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500">No skills loaded</p>
        )}
      </Section>

      <Section title="Assembled Context">
        <JsonViewer data={run.context} />
      </Section>

      <Section title="System Prompt">
        <pre className="max-h-96 overflow-auto rounded-md bg-gray-50 p-4 text-sm text-gray-800 whitespace-pre-wrap">
          {run.systemPrompt}
        </pre>
      </Section>

      <Section title="User Prompt">
        <pre className="max-h-96 overflow-auto rounded-md bg-gray-50 p-4 text-sm text-gray-800 whitespace-pre-wrap">
          {run.userPrompt}
        </pre>
      </Section>

      <Section title="LLM Response">
        <pre className="max-h-96 overflow-auto rounded-md bg-gray-50 p-4 text-sm text-gray-800 whitespace-pre-wrap">
          {run.llmResponse}
        </pre>
      </Section>

      <Section title="Parsed Output">
        <JsonViewer data={run.parsedOutput} />
      </Section>

      <Section title="Fields Written">
        <JsonViewer data={run.fieldsWritten} />
      </Section>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-gray-900">{value}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <div className="border-b border-gray-200 px-4 py-3">
        <h3 className="text-sm font-medium text-gray-900">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}
