import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Plug,
  Activity,
  Mail,
  BookOpen,
  GitBranch,
  BarChart3,
  FileText,
  Layers,
  ScrollText,
} from 'lucide-react';

interface NavItem {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  path: string;
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    items: [
      {
        label: 'Dashboard',
        icon: LayoutDashboard,
        path: '/',
      },
      {
        label: 'Integrations',
        icon: Plug,
        path: '/integrations',
      },
      {
        label: 'Tracking',
        icon: Activity,
        path: '/tracking',
      },
      {
        label: 'Customer.io',
        icon: Mail,
        path: '/customerio',
      },
    ],
  },
  {
    title: 'AI',
    items: [
      {
        label: 'Skills',
        icon: BookOpen,
        path: '/ai/skills',
      },
      {
        label: 'Workflows',
        icon: GitBranch,
        path: '/ai/workflows',
      },
      {
        label: 'Usage',
        icon: BarChart3,
        path: '/ai/usage',
      },
    ],
  },
  {
    items: [
      {
        label: 'Forms',
        icon: FileText,
        path: '/forms',
      },
      {
        label: 'Jobs',
        icon: Layers,
        path: '/jobs',
      },
      {
        label: 'Audit Log',
        icon: ScrollText,
        path: '/audit',
      },
    ],
  },
];

export function Sidebar() {
  return (
    <aside className="w-64 bg-gray-900 text-white flex flex-col h-screen overflow-y-auto">
      <div className="p-6 border-b border-gray-800">
        <h1 className="text-xl font-bold">TRH Admin</h1>
      </div>

      <nav className="flex-1 px-4 py-6 space-y-8">
        {navSections.map((section, sectionIndex) => (
          <div key={sectionIndex}>
            {section.title && (
              <h2 className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                {section.title}
              </h2>
            )}
            <div className="space-y-2">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-gray-800 text-white'
                          : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-5 w-5 flex-shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
