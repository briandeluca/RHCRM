import axios from 'axios';

// The admin UI is served from the same origin as the sidecar,
// so API calls go to /admin/api/* on the same host.
export const api = axios.create({
  baseURL: '/admin/api',
  withCredentials: true,
});

// Inject the Twenty session token into every request.
// The token is stored in memory by the AuthProvider after
// reading it from the cookie or URL.
let sessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  sessionToken = token;
}

api.interceptors.request.use((config) => {
  if (sessionToken) {
    config.headers.Authorization = `Bearer ${sessionToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 || error.response?.status === 403) {
      // Clear stale token and reload to show login screen
      localStorage.removeItem('trh_admin_token');
      window.location.href = '/admin/';
    }
    return Promise.reject(error);
  },
);

// --- Dashboard ---
export const fetchDashboard = () => api.get('/dashboard').then((r) => r.data);

// --- Integrations ---
export const fetchIntegrations = () => api.get('/integrations').then((r) => r.data);
export const fetchIntegrationDetail = (name: string) =>
  api.get(`/integrations/${name}`).then((r) => r.data);
export const triggerIntegration = (name: string) =>
  api.post(`/integrations/${name}/trigger`).then((r) => r.data);
export const retryFailedIntegration = (name: string) =>
  api.post(`/integrations/${name}/retry-failed`).then((r) => r.data);
export const fetchIntegrationConfig = (name: string) =>
  api.get(`/integrations/${name}/config`).then((r) => r.data);
export const saveIntegrationConfig = (name: string, config: Record<string, string>, isEnabled: boolean) =>
  api.post(`/integrations/${name}/config`, { config, isEnabled }).then((r) => r.data);
export const testIntegrationConnection = (name: string) =>
  api.post(`/integrations/${name}/test`).then((r) => r.data);

// --- AI Skills ---
export const fetchSkills = () => api.get('/../../api/ai/skills').then((r) => r.data);
export const fetchSkill = (id: string) => api.get(`/../../api/ai/skills/${id}`).then((r) => r.data);
export const createSkill = (data: Record<string, unknown>) =>
  api.post('/../../api/ai/skills', data).then((r) => r.data);
export const updateSkill = (id: string, data: Record<string, unknown>) =>
  api.patch(`/../../api/ai/skills/${id}`, data).then((r) => r.data);
export const deleteSkill = (id: string) =>
  api.delete(`/../../api/ai/skills/${id}`).then((r) => r.data);

// --- AI Workflows ---
export const fetchWorkflows = () => api.get('/../../api/ai/workflows').then((r) => r.data);
export const fetchWorkflow = (id: string) =>
  api.get(`/../../api/ai/workflows/${id}`).then((r) => r.data);
export const createWorkflow = (data: Record<string, unknown>) =>
  api.post('/../../api/ai/workflows', data).then((r) => r.data);
export const updateWorkflow = (id: string, data: Record<string, unknown>) =>
  api.patch(`/../../api/ai/workflows/${id}`, data).then((r) => r.data);
export const deleteWorkflow = (id: string) =>
  api.delete(`/../../api/ai/workflows/${id}`).then((r) => r.data);
export const runWorkflow = (id: string, entityId: string) =>
  api.post(`/../../api/ai/workflows/${id}/run`, { entityId }).then((r) => r.data);
export const testWorkflow = (id: string, entityId: string) =>
  api.post(`/../../api/ai/workflows/${id}/test`, { entityId }).then((r) => r.data);
export const fetchWorkflowRuns = (id: string, page = 0, limit = 50) =>
  api.get(`/../../api/ai/workflows/${id}/runs?page=${page}&limit=${limit}`).then((r) => r.data);
export const fetchTemplates = () => api.get('/../../api/ai/templates').then((r) => r.data);
export const fetchAiUsage = () => api.get('/../../api/ai/usage').then((r) => r.data);

// --- Forms ---
export const fetchForms = () => api.get('/forms').then((r) => r.data);
export const createForm = (data: Record<string, unknown>) =>
  api.post('/forms', data).then((r) => r.data);
export const updateForm = (id: string, data: Record<string, unknown>) =>
  api.patch(`/forms/${id}`, data).then((r) => r.data);
export const deleteForm = (id: string) => api.delete(`/forms/${id}`);

// --- Jobs ---
export const fetchJobsSummary = () => api.get('/jobs').then((r) => r.data);
export const fetchQueueCounts = (queue: string, status = 'active') =>
  api.get(`/jobs/${queue}?status=${status}&page=0&limit=1`).then((r) => r.data);
export const fetchQueueJobs = (queue: string, status = 'waiting', page = 0, limit = 50) =>
  api.get(`/jobs/${queue}?status=${status}&page=${page}&limit=${limit}`).then((r) => r.data);
export const fetchJobDetail = (queue: string, jobId: string) =>
  api.get(`/jobs/${queue}/${jobId}`).then((r) => r.data);
export const retryJob = (queue: string, jobId: string) =>
  api.post(`/jobs/${queue}/${jobId}/retry`).then((r) => r.data);
export const removeJob = (queue: string, jobId: string) =>
  api.delete(`/jobs/${queue}/${jobId}`);
export const cleanQueue = (queue: string, olderThanHours = 24, status: 'completed' | 'failed' = 'completed') =>
  api.post(`/jobs/${queue}/clean`, { olderThanHours, status }).then((r) => r.data);

// --- Audit Log ---
export const fetchAuditLog = (params: Record<string, string | number | undefined>) =>
  api.get('/audit-log', { params }).then((r) => r.data);

// --- Tracking ---
export const fetchTrackingStats = (range: string) =>
  api.get(`/tracking/stats?range=${range}`).then((r) => r.data);
export const fetchTrackingSessions = (range: string, page = 0, limit = 50) =>
  api.get(`/tracking/sessions?range=${range}&page=${page}&limit=${limit}`).then((r) => r.data);
export const fetchVisitorDetail = (visitorId: string) =>
  api.get(`/tracking/visitors/${visitorId}`).then((r) => r.data);
export const fetchSessionDetail = (sessionId: string) =>
  api.get(`/tracking/sessions/${sessionId}`).then((r) => r.data);

// --- Customer.io ---
export const fetchCustomerioStats = () =>
  api.get('/customerio/stats').then((r) => r.data);
export const fetchCustomerioActivity = (page = 0, limit = 50) =>
  api.get(`/customerio/activity?page=${page}&limit=${limit}`).then((r) => r.data);
export const triggerCustomerioSync = () =>
  api.post('/customerio/sync').then((r) => r.data);
export const triggerCustomerioTrackingSync = () =>
  api.post('/customerio/sync-tracking').then((r) => r.data);
export const triggerCustomerioFullSync = () =>
  api.post('/customerio/full-sync').then((r) => r.data);

// --- Auth ---
export const fetchMe = () => api.get('/me').then((r) => r.data);
