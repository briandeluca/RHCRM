import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { fetchWorkflows, fetchTemplates, createWorkflow } from '@/lib/api-client';
import { DataTable } from '@/components/shared/DataTable';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { TimeAgo } from '@/components/shared/TimeAgo';

interface Workflow {
  id: string;
  name: string;
  entityType: string;
  description: string;
  model: string;
  temperature: number;
  maxTokens: number;
  triggers: unknown[];
  contextConfig: unknown;
  skillIds: string[];
  systemPrompt: string;
  userPromptTemplate: string;
  outputMapping: unknown;
  outputSchema: unknown;
  isActive: boolean;
  createdAt: string;
  lastRunAt?: string;
}

interface Template {
  id: string;
  name: string;
  description: string;
}

export function WorkflowsPage() {
  const navigate = useNavigate();
  const [showTemplateModal, setShowTemplateModal] = useState(false);

  const { data: workflows = [], isLoading: workflowsLoading } = useQuery({
    queryKey: ['workflows'],
    queryFn: fetchWorkflows as () => Promise<Workflow[]>,
  });

  const { data: templates = [], isLoading: templatesLoading } = useQuery({
    queryKey: ['templates'],
    queryFn: fetchTemplates as () => Promise<Template[]>,
    enabled: showTemplateModal,
  });

  const createFromTemplateMutation = useMutation({
    mutationFn: (templateId: string) => createWorkflow({ templateId }),
    onSuccess: (result) => {
      setShowTemplateModal(false);
      navigate(`/ai/workflows/${result.id}`);
    },
  });

  if (workflowsLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading workflows...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Workflows</h1>
          <p className="mt-1 text-gray-600">Manage AI workflows and automation</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowTemplateModal(true)}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            From Template
          </button>
          <button
            onClick={() => navigate('/ai/workflows/new')}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            New Workflow
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <DataTable<Workflow>
          columns={[
            {
              key: 'name',
              label: 'Name',
              render: (item) => (<span className="font-medium text-gray-900">{item.name}</span>),
            },
            {
              key: 'entityType',
              label: 'Entity Type',
              render: (item) => (<span className="text-gray-900">{item.entityType}</span>),
            },
            {
              key: 'isActive',
              label: 'Status',
              render: (item) => (
                <StatusBadge status={item.isActive ? 'active' : 'inactive'} />
              ),
            },
            {
              key: 'triggers',
              label: 'Triggers',
              render: (item) => (
                <span className="inline-block rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800">
                  {Array.isArray(item.triggers) ? item.triggers.length : 0}
                </span>
              ),
            },
            {
              key: 'skillIds',
              label: 'Skills',
              render: (item) => (
                <span className="inline-block rounded-full bg-purple-100 px-2 py-1 text-xs font-medium text-purple-800">
                  {Array.isArray(item.skillIds) ? item.skillIds.length : 0}
                </span>
              ),
            },
            {
              key: 'lastRunAt',
              label: 'Last Run',
              render: (item) => (<TimeAgo date={item.lastRunAt} />),
            },
          ]}
          data={workflows}
          onRowClick={(item) => navigate(`/ai/workflows/${item.id}`)}
          emptyMessage="No workflows found"
        />
      </div>

      {/* Template Selection Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-md rounded-lg bg-white shadow-lg">
            <div className="border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-gray-900">Create from Template</h2>
            </div>

            <div className="max-h-96 overflow-y-auto px-6 py-4">
              {templatesLoading ? (
                <div className="flex items-center justify-center py-8">
                  <span className="text-gray-500">Loading templates...</span>
                </div>
              ) : templates.length === 0 ? (
                <div className="py-8 text-center text-gray-500">No templates available</div>
              ) : (
                <div className="space-y-2">
                  {templates.map((template) => (
                    <button
                      key={template.id}
                      onClick={() =>
                        createFromTemplateMutation.mutate(template.id)
                      }
                      disabled={createFromTemplateMutation.isPending}
                      className="w-full rounded-lg border border-gray-200 p-3 text-left hover:bg-gray-50 transition-colors disabled:opacity-50"
                    >
                      <div className="font-medium text-gray-900">{template.name}</div>
                      {template.description && (
                        <div className="mt-1 text-sm text-gray-600">
                          {template.description}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
              <button
                onClick={() => setShowTemplateModal(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
