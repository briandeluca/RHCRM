import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { fetchSkills } from '@/lib/api-client';
import { DataTable } from '@/components/shared/DataTable';
import { TimeAgo } from '@/components/shared/TimeAgo';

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

const categoryColors: Record<string, { bg: string; text: string }> = {
  gtm: { bg: 'bg-blue-100', text: 'text-blue-800' },
  sales_playbook: { bg: 'bg-green-100', text: 'text-green-800' },
  product_knowledge: { bg: 'bg-purple-100', text: 'text-purple-800' },
  support_kb: { bg: 'bg-orange-100', text: 'text-orange-800' },
  competitive_intel: { bg: 'bg-red-100', text: 'text-red-800' },
};

export function SkillsPage() {
  const navigate = useNavigate();
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const { data: skills = [], isLoading, error } = useQuery({
    queryKey: ['skills'],
    queryFn: fetchSkills as () => Promise<Skill[]>,
  });

  const filteredSkills = selectedCategory
    ? skills.filter((s) => s.category === selectedCategory)
    : skills;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading skills...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load skills. Please try again.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Skills</h1>
          <p className="mt-1 text-gray-600">Manage AI skills and knowledge bases</p>
        </div>
        <button
          onClick={() => navigate('/ai/skills/new')}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          New Skill
        </button>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="mb-4 flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Filter by Category:</label>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>

        <DataTable<Skill>
          columns={[
            {
              key: 'name',
              label: 'Name',
              render: (item) => (<span className="font-medium text-gray-900">{item.name}</span>),
            },
            {
              key: 'category',
              label: 'Category',
              render: (item) => {
                const colors = categoryColors[item.category] || categoryColors.gtm;
                return (
                  <span className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${colors.bg} ${colors.text}`}>
                    {item.category.replace(/_/g, ' ')}
                  </span>
                );
              },
            },
            {
              key: 'tokenCount',
              label: 'Token Count',
              render: (item) => (<span className="text-gray-900">{item.tokenCount.toLocaleString()}</span>),
            },
            {
              key: 'version',
              label: 'Version',
              render: (item) => (<span className="text-gray-900">{item.version}</span>),
            },
            {
              key: 'isActive',
              label: 'Active',
              render: (item) => (
                <div className={`inline-block h-2 w-2 rounded-full ${item.isActive ? 'bg-green-600' : 'bg-gray-400'}`} />
              ),
            },
            {
              key: 'updatedAt',
              label: 'Updated',
              render: (item) => (<TimeAgo date={item.updatedAt} />),
            },
          ]}
          data={filteredSkills}
          onRowClick={(item) => navigate(`/ai/skills/${item.id}`)}
          emptyMessage="No skills found"
        />
      </div>
    </div>
  );
}
