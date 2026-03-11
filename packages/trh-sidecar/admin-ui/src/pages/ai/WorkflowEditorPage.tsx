import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Play } from 'lucide-react';
import {
  fetchWorkflow,
  fetchSkills,
  createWorkflow,
  updateWorkflow,
  testWorkflow,
} from '@/lib/api-client';
import { JsonViewer } from '@/components/shared/JsonViewer';

interface Skill {
  id: string;
  name: string;
  category: string;
  tokenCount: number;
}

interface Workflow {
  id: string;
  name: string;
  entityType: string;
  description: string;
  model: string;
  temperature: number;
  maxTokens: number;
  triggers: unknown;
  contextConfig: unknown;
  skillIds: string[];
  systemPrompt: string;
  userPromptTemplate: string;
  outputMapping: unknown;
  outputSchema: unknown;
  isActive: boolean;
}

const ENTITY_TYPES = ['person', 'company', 'opportunity', 'ticket'];
const MODELS = ['claude-sonnet-4-5', 'claude-haiku-4-5'];

const PROMPT_VARIABLES = [
  '{{entityType}}',
  '{{entityId}}',
  '{{entity}}',
  '{{skillContent}}',
  '{{context}}',
];

export function WorkflowEditorPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const isEditMode = !!id;

  const [activeTab, setActiveTab] = useState<
    'basics' | 'skills' | 'triggers' | 'context' | 'prompt' | 'output'
  >('basics');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testEntityId, setTestEntityId] = useState('');
  const [testResult, setTestResult] = useState<unknown>(null);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    entityType: 'person',
    model: 'claude-sonnet-4-5',
    temperature: 0.7,
    maxTokens: 2000,
    triggers: [],
    contextConfig: {},
    skillIds: [] as string[],
    systemPrompt: '',
    userPromptTemplate: '',
    outputMapping: {},
    outputSchema: {},
    isActive: true,
  });

  const { data: workflow, isLoading: workflowLoading } = useQuery({
    queryKey: ['workflow', id],
    queryFn: () => (id ? fetchWorkflow(id) : Promise.resolve(null)),
    enabled: isEditMode,
  });

  const { data: skills = [] } = useQuery({
    queryKey: ['skills'],
    queryFn: fetchSkills as () => Promise<Skill[]>,
  });

  useEffect(() => {
    if (workflow) {
      setFormData({
        name: workflow.name,
        description: workflow.description,
        entityType: workflow.entityType,
        model: workflow.model,
        temperature: workflow.temperature,
        maxTokens: workflow.maxTokens,
        triggers: workflow.triggers,
        contextConfig: workflow.contextConfig,
        skillIds: workflow.skillIds,
        systemPrompt: workflow.systemPrompt,
        userPromptTemplate: workflow.userPromptTemplate,
        outputMapping: workflow.outputMapping,
        outputSchema: workflow.outputSchema,
        isActive: workflow.isActive,
      });
    }
  }, [workflow]);

  const createMutation = useMutation({
    mutationFn: () => createWorkflow(formData),
    onSuccess: (result) => {
      navigate(`/ai/workflows/${result.id}`);
    },
    onError: (error: any) => {
      setSaveError(error.response?.data?.message || 'Failed to create workflow');
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => (id ? updateWorkflow(id, formData) : Promise.reject('No workflow ID')),
    onSuccess: () => {
      setSaveError(null);
    },
    onError: (error: any) => {
      setSaveError(error.response?.data?.message || 'Failed to update workflow');
    },
  });

  const testMutation = useMutation({
    mutationFn: () => (id ? testWorkflow(id, testEntityId) : Promise.reject('No workflow ID')),
    onSuccess: (result) => {
      setTestResult(result);
    },
    onError: (error: any) => {
      setSaveError(error.response?.data?.message || 'Test failed');
    },
  });

  if (isEditMode && workflowLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading workflow...</span>
      </div>
    );
  }

  const handleSave = () => {
    setSaveError(null);
    if (isEditMode) {
      updateMutation.mutate();
    } else {
      createMutation.mutate();
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const selectedSkillsData = skills.filter((s) => formData.skillIds.includes(s.id));
  const totalTokens = selectedSkillsData.reduce((sum, s) => sum + s.tokenCount, 0);

  const categoryMap: Record<string, Skill[]> = {};
  selectedSkillsData.forEach((skill) => {
    if (!categoryMap[skill.category]) {
      categoryMap[skill.category] = [];
    }
    categoryMap[skill.category].push(skill);
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <button
          onClick={() => navigate('/ai/workflows')}
          className="flex items-center gap-1 text-blue-600 hover:text-blue-700 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Workflows
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          {isEditMode ? 'Edit Workflow' : 'Create New Workflow'}
        </h1>
        <p className="mt-1 text-gray-600">
          {isEditMode ? 'Update workflow configuration' : 'Set up a new AI workflow'}
        </p>
      </div>

      {saveError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          {saveError}
        </div>
      )}

      {isEditMode && (
        <button
          onClick={() => navigate(`/ai/workflows/${id}/runs`)}
          className="text-sm text-blue-600 hover:text-blue-700 transition-colors"
        >
          View Runs →
        </button>
      )}

      <div className="rounded-lg border border-gray-200 bg-white">
        {/* Tabs */}
        <div className="flex border-b border-gray-200">
          {(['basics', 'skills', 'triggers', 'context', 'prompt', 'output'] as const).map(
            (tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                  activeTab === tab
                    ? 'border-b-2 border-blue-600 text-blue-600'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ),
          )}
        </div>

        {/* Tab Content */}
        <div className="p-6">
          {/* Basics Tab */}
          {activeTab === 'basics' && (
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Workflow name"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Workflow description"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Entity Type</label>
                  <select
                    value={formData.entityType}
                    onChange={(e) => setFormData({ ...formData, entityType: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {ENTITY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">Model</label>
                  <select
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {MODELS.map((model) => (
                      <option key={model} value={model}>
                        {model}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Temperature (0-1)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={formData.temperature}
                    onChange={(e) =>
                      setFormData({ ...formData, temperature: parseFloat(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">Max Tokens</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.maxTokens}
                    onChange={(e) =>
                      setFormData({ ...formData, maxTokens: parseInt(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="rounded border border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500"
                />
                <label htmlFor="isActive" className="text-sm font-medium text-gray-700">
                  Active
                </label>
              </div>
            </div>
          )}

          {/* Skills Tab */}
          {activeTab === 'skills' && (
            <div className="space-y-6">
              <div className="rounded-lg bg-gray-50 p-4">
                <div className="text-sm font-medium text-gray-700">Token Budget</div>
                <div className="mt-2 text-2xl font-bold text-gray-900">
                  {totalTokens.toLocaleString()} tokens
                </div>
              </div>

              <div className="space-y-4">
                {skills.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">No skills available</div>
                ) : (
                  skills.map((skill) => (
                    <div key={skill.id} className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        id={`skill-${skill.id}`}
                        checked={formData.skillIds.includes(skill.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setFormData({
                              ...formData,
                              skillIds: [...formData.skillIds, skill.id],
                            });
                          } else {
                            setFormData({
                              ...formData,
                              skillIds: formData.skillIds.filter((id) => id !== skill.id),
                            });
                          }
                        }}
                        className="mt-1 rounded border border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500"
                      />
                      <label htmlFor={`skill-${skill.id}`} className="flex-1">
                        <div className="font-medium text-gray-900">{skill.name}</div>
                        <div className="mt-1 flex items-center gap-2 text-sm text-gray-600">
                          <span className="inline-block rounded-full bg-gray-200 px-2 py-0.5 text-xs">
                            {skill.category}
                          </span>
                          <span>{skill.tokenCount.toLocaleString()} tokens</span>
                        </div>
                      </label>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Triggers Tab */}
          {activeTab === 'triggers' && (
            <div className="space-y-4">
              <label className="block text-sm font-medium text-gray-700">Triggers (JSON)</label>
              <textarea
                value={JSON.stringify(formData.triggers, null, 2)}
                onChange={(e) => {
                  try {
                    setFormData({
                      ...formData,
                      triggers: JSON.parse(e.target.value),
                    });
                  } catch {
                    // Allow editing JSON even if invalid
                  }
                }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ minHeight: '300px' }}
              />
              <p className="text-xs text-gray-500">
                Define triggers as a JSON array. Trigger builder coming soon.
              </p>
            </div>
          )}

          {/* Context Tab */}
          {activeTab === 'context' && (
            <div className="space-y-4">
              <label className="block text-sm font-medium text-gray-700">
                Context Config (JSON)
              </label>
              <textarea
                value={JSON.stringify(formData.contextConfig, null, 2)}
                onChange={(e) => {
                  try {
                    setFormData({
                      ...formData,
                      contextConfig: JSON.parse(e.target.value),
                    });
                  } catch {
                    // Allow editing JSON even if invalid
                  }
                }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ minHeight: '300px' }}
              />
              <p className="text-xs text-gray-500">
                Configure context extraction. Context builder coming soon.
              </p>
            </div>
          )}

          {/* Prompt Tab */}
          {activeTab === 'prompt' && (
            <div className="space-y-6">
              <div className="grid grid-cols-3 gap-6">
                <div className="col-span-2 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      System Prompt
                    </label>
                    <textarea
                      value={formData.systemPrompt}
                      onChange={(e) =>
                        setFormData({ ...formData, systemPrompt: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      style={{ minHeight: '200px' }}
                      placeholder="System instructions for the AI model..."
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      User Prompt Template
                    </label>
                    <textarea
                      value={formData.userPromptTemplate}
                      onChange={(e) =>
                        setFormData({ ...formData, userPromptTemplate: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      style={{ minHeight: '200px' }}
                      placeholder="User message template with variables..."
                    />
                  </div>
                </div>

                <div className="rounded-lg bg-gray-50 p-4 h-fit">
                  <div className="text-sm font-medium text-gray-700 mb-3">Variables</div>
                  <div className="space-y-2">
                    {PROMPT_VARIABLES.map((variable) => (
                      <div
                        key={variable}
                        className="rounded bg-white px-2 py-1 font-mono text-xs text-gray-600"
                      >
                        {variable}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Output Tab */}
          {activeTab === 'output' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Output Mapping (JSON)
                  </label>
                  <textarea
                    value={JSON.stringify(formData.outputMapping, null, 2)}
                    onChange={(e) => {
                      try {
                        setFormData({
                          ...formData,
                          outputMapping: JSON.parse(e.target.value),
                        });
                      } catch {
                        // Allow editing JSON even if invalid
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    style={{ minHeight: '250px' }}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Output Schema (JSON)
                  </label>
                  <textarea
                    value={JSON.stringify(formData.outputSchema, null, 2)}
                    onChange={(e) => {
                      try {
                        setFormData({
                          ...formData,
                          outputSchema: JSON.parse(e.target.value),
                        });
                      } catch {
                        // Allow editing JSON even if invalid
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    style={{ minHeight: '250px' }}
                  />
                </div>
              </div>

              {isEditMode && (
                <div className="space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
                  <div className="text-sm font-medium text-gray-700">Test Workflow</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={testEntityId}
                      onChange={(e) => setTestEntityId(e.target.value)}
                      placeholder="Entity ID to test with"
                      className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      onClick={() => testMutation.mutate()}
                      disabled={testMutation.isPending || !testEntityId}
                      className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
                    >
                      <Play className="h-4 w-4" />
                      Test
                    </button>
                  </div>

                  {testResult != null && (
                    <div className="mt-4">
                      <div className="text-xs font-medium text-gray-700 mb-2">Test Result</div>
                      <JsonViewer data={testResult} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="rounded-lg bg-blue-600 px-6 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
        >
          {isSaving ? 'Saving...' : 'Save Workflow'}
        </button>
      </div>
    </div>
  );
}
