import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './lib/auth';
import { AdminShell } from './components/layout/AdminShell';
import { DashboardPage } from './pages/DashboardPage';
import { IntegrationsPage } from './pages/integrations/IntegrationsPage';
import { IntegrationDetailPage } from './pages/integrations/IntegrationDetailPage';
import { SkillsPage } from './pages/ai/SkillsPage';
import { SkillEditorPage } from './pages/ai/SkillEditorPage';
import { WorkflowsPage } from './pages/ai/WorkflowsPage';
import { WorkflowEditorPage } from './pages/ai/WorkflowEditorPage';
import { WorkflowRunsPage } from './pages/ai/WorkflowRunsPage';
import { WorkflowRunDetailPage } from './pages/ai/WorkflowRunDetailPage';
import { AiUsagePage } from './pages/ai/AiUsagePage';
import { FormsPage } from './pages/forms/FormsPage';
import { JobsPage } from './pages/jobs/JobsPage';
import { AuditLogPage } from './pages/audit/AuditLogPage';
import { TrackingDashboardPage } from './pages/tracking/TrackingDashboardPage';
import { VisitorDetailPage } from './pages/tracking/VisitorDetailPage';
import { CustomerioDashboardPage } from './pages/customerio/CustomerioDashboardPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename="/admin">
        <AuthProvider>
          <Routes>
            <Route element={<AdminShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="integrations" element={<IntegrationsPage />} />
              <Route path="integrations/:name" element={<IntegrationDetailPage />} />
              <Route path="ai/skills" element={<SkillsPage />} />
              <Route path="ai/skills/new" element={<SkillEditorPage />} />
              <Route path="ai/skills/:id" element={<SkillEditorPage />} />
              <Route path="ai/workflows" element={<WorkflowsPage />} />
              <Route path="ai/workflows/new" element={<WorkflowEditorPage />} />
              <Route path="ai/workflows/:id" element={<WorkflowEditorPage />} />
              <Route path="ai/workflows/:id/runs" element={<WorkflowRunsPage />} />
              <Route path="ai/workflows/:workflowId/runs/:runId" element={<WorkflowRunDetailPage />} />
              <Route path="ai/usage" element={<AiUsagePage />} />
              <Route path="tracking" element={<TrackingDashboardPage />} />
              <Route path="tracking/visitors/:visitorId" element={<VisitorDetailPage />} />
              <Route path="customerio" element={<CustomerioDashboardPage />} />
              <Route path="forms" element={<FormsPage />} />
              <Route path="jobs" element={<JobsPage />} />
              <Route path="audit" element={<AuditLogPage />} />
              <Route path="*" element={<Navigate to="" replace />} />
            </Route>
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
