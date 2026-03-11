import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import {
  fetchForms,
  createForm,
  updateForm,
  deleteForm,
} from '@/lib/api-client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { DataTable } from '@/components/shared/DataTable';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

interface Form {
  id: string;
  formName: string;
  displayName: string;
  lifecycleStage: string;
  customerIoEvent: string;
  createOpportunity: boolean;
  opportunityPipeline?: string;
  notifyOwner: boolean;
  isActive: boolean;
}

type FormFieldValue = string | boolean;

interface FormData {
  formName: string;
  displayName: string;
  lifecycleStage: string;
  customerIoEvent: string;
  createOpportunity: boolean;
  opportunityPipeline?: string;
  notifyOwner: boolean;
  isActive: boolean;
}

const LIFECYCLE_STAGES = ['LEAD', 'MQL', 'SQL', 'CUSTOMER', 'PARTNER'];

function FormModal({
  open,
  form,
  onSubmit,
  onClose,
  isSubmitting,
}: {
  open: boolean;
  form: FormData | null;
  onSubmit: (data: FormData) => void;
  onClose: () => void;
  isSubmitting: boolean;
}) {
  const [formData, setFormData] = useState<FormData>(
    form || {
      formName: '',
      displayName: '',
      lifecycleStage: 'LEAD',
      customerIoEvent: '',
      createOpportunity: false,
      opportunityPipeline: '',
      notifyOwner: false,
      isActive: true,
    }
  );

  const handleChange = (
    field: keyof FormData,
    value: FormFieldValue
  ) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="relative w-full max-w-md rounded-lg bg-white shadow-lg">
        <div className="border-b border-gray-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            {form ? 'Edit Form' : 'Add Form'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Form Name
            </label>
            <input
              type="text"
              required
              value={formData.formName}
              onChange={(e) => handleChange('formName', e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
              placeholder="e.g., contact_us"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">
              Display Name
            </label>
            <input
              type="text"
              value={formData.displayName}
              onChange={(e) => handleChange('displayName', e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
              placeholder="Contact Us"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">
              Lifecycle Stage
            </label>
            <select
              value={formData.lifecycleStage}
              onChange={(e) => handleChange('lifecycleStage', e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
            >
              {LIFECYCLE_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">
              Customer.io Event Name
            </label>
            <input
              type="text"
              value={formData.customerIoEvent}
              onChange={(e) => handleChange('customerIoEvent', e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
              placeholder="event_name"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="createOpportunity"
              checked={formData.createOpportunity}
              onChange={(e) => handleChange('createOpportunity', e.target.checked)}
              className="rounded border border-gray-300"
            />
            <label htmlFor="createOpportunity" className="text-sm font-medium text-gray-700">
              Create Opportunity
            </label>
          </div>

          {formData.createOpportunity && (
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Opportunity Pipeline
              </label>
              <input
                type="text"
                value={formData.opportunityPipeline || ''}
                onChange={(e) => handleChange('opportunityPipeline', e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
                placeholder="sales"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="notifyOwner"
              checked={formData.notifyOwner}
              onChange={(e) => handleChange('notifyOwner', e.target.checked)}
              className="rounded border border-gray-300"
            />
            <label htmlFor="notifyOwner" className="text-sm font-medium text-gray-700">
              Notify Owner
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isActive"
              checked={formData.isActive}
              onChange={(e) => handleChange('isActive', e.target.checked)}
              className="rounded border border-gray-300"
            />
            <label htmlFor="isActive" className="text-sm font-medium text-gray-700">
              Active
            </label>
          </div>
        </form>

        <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => handleSubmit(new Event('submit') as unknown as React.FormEvent)}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 rounded-lg transition-colors"
          >
            {isSubmitting ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FormsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingForm, setEditingForm] = useState<Form | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deletingFormId, setDeletingFormId] = useState<string | null>(null);

  const queryClient = useQueryClient();

  const { data: forms, isLoading, error } = useQuery({
    queryKey: ['forms'],
    queryFn: fetchForms as () => Promise<Form[]>,
  });

  const createMutation = useMutation({
    mutationFn: (data: FormData) => createForm(data as unknown as Record<string, unknown>),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['forms'] });
      setModalOpen(false);
      setEditingForm(null);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: { id: string; form: FormData }) =>
      updateForm(data.id, data.form as unknown as Record<string, unknown>),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['forms'] });
      setModalOpen(false);
      setEditingForm(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteForm(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['forms'] });
      setConfirmOpen(false);
      setDeletingFormId(null);
    },
  });

  const handleAddForm = () => {
    setEditingForm(null);
    setModalOpen(true);
  };

  const handleEditForm = (form: Form) => {
    setEditingForm(form);
    setModalOpen(true);
  };

  const handleSubmitForm = (data: FormData) => {
    if (editingForm) {
      updateMutation.mutate({ id: editingForm.id, form: data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleDeleteClick = (formId: string) => {
    setDeletingFormId(formId);
    setConfirmOpen(true);
  };

  const handleConfirmDelete = () => {
    if (deletingFormId) {
      deleteMutation.mutate(deletingFormId);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading forms...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load forms. Please try again.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Forms</h1>
          <p className="mt-1 text-gray-600">Manage form configurations</p>
        </div>
        <button
          onClick={handleAddForm}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Add Form
        </button>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <DataTable<Form>
          columns={[
            {
              key: 'formName',
              label: 'Form Name',
              render: (item) => (<span className="font-medium text-gray-900">{item.formName}</span>),
            },
            {
              key: 'displayName',
              label: 'Display Name',
            },
            {
              key: 'lifecycleStage',
              label: 'Lifecycle Stage',
            },
            {
              key: 'customerIoEvent',
              label: 'Customer.io Event',
            },
            {
              key: 'createOpportunity',
              label: 'Create Opportunity',
              render: (item) => (
                <span className="text-sm text-gray-600">
                  {item.createOpportunity ? 'Yes' : 'No'}
                </span>
              ),
            },
            {
              key: 'isActive',
              label: 'Active',
              render: (item) => (
                <StatusBadge status={item.isActive ? 'active' : 'inactive'} />
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              render: (item) => (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleEditForm(item)}
                    className="text-blue-600 hover:text-blue-700 transition-colors"
                    title="Edit"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteClick(item.id)}
                    className="text-red-600 hover:text-red-700 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ),
            },
          ]}
          data={forms || []}
          emptyMessage="No forms found"
        />
      </div>

      <FormModal
        open={modalOpen}
        form={editingForm || null}
        onSubmit={handleSubmitForm}
        onClose={() => {
          setModalOpen(false);
          setEditingForm(null);
        }}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
      />

      <ConfirmDialog
        open={confirmOpen}
        title="Delete Form"
        message={`Are you sure you want to delete this form? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setConfirmOpen(false);
          setDeletingFormId(null);
        }}
      />
    </div>
  );
}
