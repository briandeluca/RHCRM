import { LogOut, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth';

/** True when the admin panel is loaded inside an iframe (e.g. embedded in Twenty). */
const isEmbedded = window.self !== window.top;

export function Header() {
  const { user } = useAuth();

  const handleLogout = () => {
    localStorage.removeItem('trh_admin_token');
    window.location.href = '/';
  };

  const handleBackToCRM = () => {
    if (isEmbedded) {
      // Tell the parent (Twenty + inject.js) to close the admin panel
      window.parent.postMessage('trh-admin-close', '*');
    } else {
      window.location.href = '/';
    }
  };

  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email
    : '';

  return (
    <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
      <div className="flex items-center gap-3">
        {isEmbedded && (
          <button
            onClick={handleBackToCRM}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
            title="Back to CRM"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <h2 className="text-lg font-semibold text-gray-900">TRH Admin Panel</h2>
      </div>

      <div className="flex items-center gap-4">
        {user && (
          <span className="text-sm text-gray-700">{displayName}</span>
        )}

        {!isEmbedded && (
          <a
            href="/"
            className="text-sm text-blue-600 hover:text-blue-700 font-medium"
          >
            Twenty CRM
          </a>
        )}

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
          title="Logout"
        >
          <LogOut className="h-4 w-4" />
          <span className="sr-only">Logout</span>
        </button>
      </div>
    </header>
  );
}
