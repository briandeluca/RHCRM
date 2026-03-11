import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { fetchSkill, createSkill, updateSkill, deleteSkill } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

interface Skill {
  id: string;
  name: string;
  category: string;
  description: string;
  content: string;
  tokenCount: number;
  version: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const CATEGORIES = ['gtm', 'sales_playbook', 'product_knowledge', 'support_kb', 'competitive_intel'];

export function SkillEditorPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const isEditMode = !!id;

  const [formData, setFormData] = useState({
    name: '',
    category: 'gtm',
    description: '',
    content: '',
    isActive: true,
  });

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { data: skill, isLoading } = useQuery({
    queryKey: ['skill', id],
    queryFn: () => (id ? fetchSkill(id) : Promise.resolve(null)),
    enabled: isEditMode,
  });

  useEffect(() => {
    if (skill) {
      setFormData({
        name: skill.name,
        category: skill.category,
        description: skill.description,
        content: skill.content,
        isActive: skill.isActive,
      });
    }
  }, [skill]);

  const createMutation = useMutation({
    mutationFn: () => createSkill(formData),
    onSuccess: (result) => {
      navigate(`/ai/skills/${result.id}`);
    },
    onError: (error: any) => {
      setSaveError(error.response?.data?.message || 'Failed to create skill');
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => (id ? updateSkill(id, formData) : Promise.reject('No skill ID')),
    onSuccess: () => {
      setSaveError(null);
    },
    onError: (error: any) => {
      setSaveError(error.response?.data?.message || 'Failed to update skill');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => (id ? deleteSkill(id) : Promise.reject('No skill ID')),
    onSuccess: () => {
      navigate('/ai/skills');
    },
    onError: (error: any) => {
      setSaveError(error.response?.data?.message || 'Failed to delete skill');
    },
  });

  const tokenCount = Math.round(formData.content.length / 4);

  if (isEditMode && isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading skill...</span>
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

  const handleDelete = () => {
    deleteMutation.mutate();
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const isDeleting = deleteMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <button
          onClick={() => navigate('/ai/skills')}
          className="flex items-center gap-1 text-blue-600 hover:text-blue-700 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Skills
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          {isEditMode ? 'Edit Skill' : 'Create New Skill'}
        </h1>
        <p className="mt-1 text-gray-600">
          {isEditMode ? 'Update skill details and content' : 'Add a new AI skill to the knowledge base'}
        </p>
      </div>

      {saveError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          {saveError}
        </div>
      )}

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="space-y-6">
          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700">Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g., Sales Methodology"
            />
          </div>

          {/* Category */}
          <div>
            <label className="block text-sm font-medium text-gray-700">Category</label>
            <select
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-700">Description</label>
            <input
              type="text"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Brief description of this skill"
            />
          </div>

          {/* Content */}
          <div>
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-gray-700">Content</label>
              <span className="inline-block rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
                ~{tokenCount.toLocaleString()} tokens
              </span>
            </div>
            <textarea
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ minHeight: '400px' }}
              placeholder="Markdown skill content..."
            />
            <p className="mt-1 text-xs text-gray-500">
              Token count is estimated as content length / 4. Actual token usage may vary.
            </p>
          </div>

          {/* Active Toggle */}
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

          {/* Buttons */}
          <div className="flex items-center justify-between border-t border-gray-200 pt-6">
            <div>
              {isEditMode && (
                <button
                  onClick={() => setShowDeleteDialog(true)}
                  disabled={isDeleting}
                  className="flex items-center gap-2 rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              )}
            </div>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save Skill'}
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={showDeleteDialog}
        title="Delete Skill"
        message={`Are you sure you want to delete "${formData.name}"? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
