import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { fetchMe, setSessionToken } from './api-client';

type AdminUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  workspaceMemberRole: string;
};

type AuthState = {
  user: AdminUser | null;
  loading: boolean;
  error: string | null;
};

const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  error: null,
});

export function useAuth() {
  return useContext(AuthContext);
}

// Twenty CRM URL (same host, port 3000)
function getTwentyUrl(): string {
  const host = window.location.hostname;
  return `http://${host}:3000`;
}

// Try to extract a raw JWT (eyJ...) from whatever the user pasted.
// Handles: raw JWT, full tokenPair JSON, URL-encoded JSON, quoted strings.
function normalizeToken(raw: string): string {
  const trimmed = raw.trim();

  // Already a JWT — starts with eyJ
  if (trimmed.startsWith('eyJ')) {
    return trimmed;
  }

  // Try URL-decoding first
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // not URL-encoded, use as-is
  }

  // Try parsing as JSON (full tokenPair object)
  try {
    const parsed = JSON.parse(decoded);
    // Twenty uses { accessOrWorkspaceAgnosticToken: { token: "eyJ..." } }
    if (parsed?.accessOrWorkspaceAgnosticToken?.token) {
      return parsed.accessOrWorkspaceAgnosticToken.token;
    }
    // Fallback: { accessToken: { token: "eyJ..." } }
    if (parsed?.accessToken?.token) {
      return parsed.accessToken.token;
    }
    // Simple: { token: "eyJ..." }
    if (parsed?.token && typeof parsed.token === 'string') {
      return parsed.token;
    }
  } catch {
    // not JSON
  }

  // Strip surrounding quotes
  if ((decoded.startsWith('"') && decoded.endsWith('"')) ||
      (decoded.startsWith("'") && decoded.endsWith("'"))) {
    return decoded.slice(1, -1);
  }

  return trimmed;
}

function extractToken(): string | null {
  // 1. Check URL query param (for redirects from Twenty)
  const params = new URLSearchParams(window.location.search);
  const urlToken = params.get('token');
  if (urlToken) {
    const url = new URL(window.location.href);
    url.searchParams.delete('token');
    window.history.replaceState({}, '', url.toString());
    return normalizeToken(urlToken);
  }

  // 2. Check cookie — Twenty stores auth as tokenPair cookie
  const cookies = document.cookie.split(';');
  for (const cookie of cookies) {
    const [name, ...rest] = cookie.trim().split('=');
    const value = rest.join('=');
    if (name === 'tokenPair') {
      const token = normalizeToken(value);
      if (token.startsWith('eyJ')) return token;
    }
  }

  // 3. Check localStorage fallback
  const stored = localStorage.getItem('trh_admin_token');
  if (stored) return stored;

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const token = extractToken();

    if (!token) {
      setState({ user: null, loading: false, error: 'No session token found' });
      return;
    }

    setSessionToken(token);
    localStorage.setItem('trh_admin_token', token);

    fetchMe()
      .then((user) => {
        setState({ user, loading: false, error: null });
      })
      .catch(() => {
        localStorage.removeItem('trh_admin_token');
        setSessionToken(null);
        setState({ user: null, loading: false, error: 'Session expired or invalid' });
      });
  }, []);

  if (state.loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-gray-500">Authenticating...</div>
      </div>
    );
  }

  if (!state.user) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-6">
        <h1 className="text-2xl font-semibold text-gray-900">TRH Admin</h1>
        <p className="text-gray-500">{state.error || 'Not authorized'}</p>

        <div className="flex flex-col items-center gap-3">
          <a
            href={getTwentyUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Open Twenty to Sign In
          </a>
          <p className="max-w-sm text-center text-xs text-gray-400">
            Log into Twenty first, then paste your session token below.
          </p>
        </div>

        <TokenInput
          onSubmit={(raw) => {
            const token = normalizeToken(raw);
            setSessionToken(token);
            localStorage.setItem('trh_admin_token', token);
            setState({ user: null, loading: true, error: null });
            fetchMe()
              .then((user) => {
                setState({ user, loading: false, error: null });
              })
              .catch(() => {
                localStorage.removeItem('trh_admin_token');
                setSessionToken(null);
                setState({
                  user: null,
                  loading: false,
                  error: 'Invalid token. Paste the FULL tokenPair cookie value (the entire JSON blob) or just the accessToken JWT.',
                });
              });
          }}
        />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={state}>
      {children}
    </AuthContext.Provider>
  );
}

// Small inline component for manual token entry
function TokenInput({ onSubmit }: { onSubmit: (token: string) => void }) {
  const [token, setToken] = useState('');
  const [showInput, setShowInput] = useState(false);

  if (!showInput) {
    return (
      <button
        onClick={() => setShowInput(true)}
        className="text-xs text-blue-500 underline hover:text-blue-700"
      >
        Paste token manually
      </button>
    );
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-2 px-4">
      <label className="text-xs font-medium text-gray-600">
        Paste your tokenPair cookie value
      </label>
      <textarea
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder={'Paste the full tokenPair cookie value here.\nIt will look like: {"accessToken":{"token":"eyJ..."},...}'}
        rows={3}
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
      />
      <div className="flex gap-2">
        <button
          onClick={() => {
            if (token.trim()) onSubmit(token.trim());
          }}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Connect
        </button>
      </div>
      <div className="rounded-md bg-gray-50 p-3 text-xs text-gray-500">
        <p className="font-medium mb-1">How to get your token:</p>
        <ol className="list-decimal list-inside space-y-1">
          <li>Open Twenty at <a href={getTwentyUrl()} target="_blank" rel="noopener noreferrer" className="text-blue-500 underline">{getTwentyUrl()}</a> and sign in</li>
          <li>Press F12 to open Developer Tools</li>
          <li>Go to Application tab &rarr; Cookies &rarr; localhost</li>
          <li>Find the <code className="bg-gray-200 px-1 rounded">tokenPair</code> cookie</li>
          <li>Double-click the Value cell and copy the entire value</li>
          <li>Paste it above</li>
        </ol>
      </div>
    </div>
  );
}
