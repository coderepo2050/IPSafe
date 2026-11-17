import { Switch, Route, Redirect } from "wouter";
import { lazy, Suspense } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ui/theme-provider";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import {
  LayoutPreferenceProvider,
} from "@/hooks/use-layout-preference";
import { CapabilitiesProvider } from "@/contexts/CapabilitiesContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { PrivacyConsentProvider } from "@/contexts/PrivacyConsentContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { SessionExpiredRedirectHandler } from "@/components/auth/SessionExpiredRedirectHandler";
import { ConsentModal } from "@/components/privacy/ConsentModal";
import { ForcePasswordChangeDialog } from "@/components/auth/ChangePasswordDialog";
import { SecurityQuestionsDialog } from "@/components/auth/SecurityQuestionsDialog";
import { PrivacyNoticeModal } from "@/components/privacy/PrivacyNoticeModal";
import { ContextMenuGuard } from "@/components/security/ContextMenuGuard";
import { EnvironmentBadge } from "@/components/EnvironmentBadge";
import AppLayout from "@/components/layout/AppLayout";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

// ─── Eager (critical path) ──────────────────────────────────────────────────
import Login from "@/pages/auth/Login";
import ForgotPassword from "@/pages/auth/ForgotPassword";
import NotFound from "@/pages/common/not-found";
import PermissionDenied from "@/pages/common/PermissionDenied";

// ─── Lazy-loaded pages ────────────────────────────────────────────────────────
// Dashboard
const DashboardPage = lazy(() => import("@/pages/dashboard/DashboardPage"));
const QuickSetup = lazy(() => import("@/pages/QuickSetup"));
const QuickSetup2 = lazy(() => import("@/pages/QuickSetup2"));

// Import Connectors
const ImportConnectorsPage = lazy(() => import("@/pages/import-connectors/ImportConnectorsPage"));
const NewS3ConnectorPage = lazy(() => import("@/pages/import-connectors/NewS3ConnectorPage"));
const NewGCSConnectorPage = lazy(() => import("@/pages/import-connectors/NewGCSConnectorPage"));
const NewAzureConnectorPage = lazy(() => import("@/pages/import-connectors/NewAzureConnectorPage"));
const NewFileShareConnectorPage = lazy(() => import("@/pages/import-connectors/NewFileShareConnectorPage"));
const NewGoogleDriveConnectorPage = lazy(() => import("@/pages/import-connectors/NewGoogleDriveConnectorPage"));
const NewFileUploadConnectorPage = lazy(() => import("@/pages/import-connectors/NewFileUploadConnectorPage"));

// Parser Profiles
const ParsersPage = lazy(() => import("@/pages/parser-profiles/ParsersPage"));
const NewParserPage = lazy(() => import("@/pages/parser-profiles/NewParserPage"));
const NewAzureParserPage = lazy(() => import("@/pages/parser-profiles/NewAzureParserPage"));
const NewGoogleParserPage = lazy(() => import("@/pages/parser-profiles/NewGoogleParserPage"));
const NewTesseractParserPage = lazy(() => import("@/pages/parser-profiles/NewTesseractParserPage"));
const NewPaddleParserPage = lazy(() => import("@/pages/parser-profiles/NewPaddleParserPage"));
const NewUnstructuredParserPage = lazy(() => import("@/pages/parser-profiles/NewUnstructuredParserPage"));
const DocumentAnalyzerPage = lazy(() => import("@/pages/parser-profiles/DocumentAnalyzerPage"));

// Pipeline stages
const TextprocessingPage = lazy(() => import("@/pages/textprocessing/TextprocessingPage"));
const ChunkingPage = lazy(() => import("@/pages/chunking/ChunkingPage"));
const EmbeddingPage = lazy(() => import("@/pages/embedding/EmbeddingPage"));
const EntityExtractionPage = lazy(() => import("@/pages/entity-extraction/EntityExtractionPage"));
const ClassificationPage = lazy(() => import("@/pages/classification/ClassificationPage"));
const ExportPage = lazy(() => import("@/pages/export/ExportPage"));

// Test dataset
const TestDataSetPage = lazy(() => import("@/pages/test-dataset/TestDataSetPage"));
const TestFileViewPage = lazy(() => import("@/pages/test-dataset/TestFileViewPage"));

// Jobs / pipelines
const ProcessJobsPage = lazy(() => import("@/pages/process-jobs/ProcessJobsPage"));
const VectorPipelinesPage = lazy(() => import("@/pages/vector-pipelines/VectorPipelinesPage"));

// Designers (heavy – ReactFlow)
const PipelineDesigner = lazy(() => import("@/pages/pipeline-designer/PipelineDesigner"));
const NewProcessDesigner = lazy(() => import("@/pages/new-process-designer/NewProcessDesigner"));

// API management
const ApiPage = lazy(() => import("@/pages/api/ApiPage"));
const ApiLogsPage = lazy(() => import("@/pages/api-logs/ApiLogsPage"));
const ApiMetricsPage = lazy(() => import("@/pages/api-metrics/ApiMetricsPage"));
const TestAPIMetricsPage = lazy(() => import("@/pages/test-api-metrics/TestAPIMetricsPage"));
const CreateApiPage = lazy(() => import("@/pages/create-api/CreateApiPage"));
const CreateAPIFormPage = lazy(() => import("@/pages/create-api-form/CreateAPIFormPage"));
const TestApiPage = lazy(() => import("@/pages/test-api/TestApiPage"));
const ManageApisNewPage = lazy(() => import("@/pages/manage-apis-new/ManageApisNewPage"));
const RedesignApiPage = lazy(() => import("@/pages/redesign-api/RedesignApiPage"));
const TestParserPage = lazy(() => import("@/pages/test-parser/TestParserPage"));

// Evaluation
const EvaluationSingleNewPage = lazy(() => import("@/pages/Evaluation/EvaluationSingleNew"));
const EvaluationMetricsPage = lazy(() => import("@/pages/evaluation-metrics/EvaluationMetricsPage"));
const EvaluationMetricsNewPage = lazy(() => import("@/pages/evaluation-metrics-new/EvaluationMetricsNewPage"));

// RTG / Chat
const RTGPage = lazy(() => import("@/pages/rtg/RTGPage"));
const ChatWithCKPage = lazy(() => import("@/pages/chat-with-ck/ChatWithCKPage"));
const ChatAdminPage = lazy(() => import("@/pages/chat-with-ck/admin/ChatAdminPage"));

// Workflow designer (heavy – ReactFlow)
const WorkflowListPage = lazy(() => import("@/pages/workflow-designer/WorkflowListPage"));
const WorkflowDesignerPage = lazy(() => import("@/pages/workflow-designer/WorkflowDesignerPage"));
const WorkflowRunsPage = lazy(() => import("@/pages/workflow-designer/WorkflowRunsPage"));

// Guardrails
const GuardrailsPage = lazy(() => import("@/pages/guardrails/GuardrailsPage"));

// FinOps
const CostingPage = lazy(() => import("@/pages/costing/CostingPage"));

// System settings
const HealthReportPage = lazy(() => import("@/pages/system-settings/HealthReportPage"));
const ConnectorsPage = lazy(() => import("@/pages/system-settings/ConnectorsPage"));

// User management (admin only)
const UserManagementPage = lazy(() => import("@/pages/admin/UserManagementPage"));

// Help
const HelpGuidePage = lazy(() => import("@/pages/help/HelpGuidePage"));

// Misc

// ─── Suspense fallback ────────────────────────────────────────────────────────
function PageLoader() {
  return (
    <div className="flex h-screen w-full items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/forgot-password" component={ForgotPassword} />

        {/* Permission denied — any authenticated user */}
        <Route path="/403">
          <ProtectedRoute>
            <PermissionDenied />
          </ProtectedRoute>
        </Route>

        {/* User Management — admin only */}
        <Route path="/admin/users">
          <ProtectedRoute allowedRoles={["admin"]}>
            <AppLayout>
              <UserManagementPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>

        {/* Full-screen parser profile pages (without AppLayout) - Must come before the general "/" route */}
        <Route path="/document-analyzer">
          <ProtectedRoute>
            <DocumentAnalyzerPage />
          </ProtectedRoute>
        </Route>
        <Route path="/parsers/new-azure">
          <ProtectedRoute>
            <NewAzureParserPage />
          </ProtectedRoute>
        </Route>
        <Route path="/parsers/new-google">
          <ProtectedRoute>
            <NewGoogleParserPage />
          </ProtectedRoute>
        </Route>
        <Route path="/parsers/new-tesseract">
          <ProtectedRoute>
            <NewTesseractParserPage />
          </ProtectedRoute>
        </Route>
        <Route path="/parsers/new-paddle">
          <ProtectedRoute>
            <NewPaddleParserPage />
          </ProtectedRoute>
        </Route>
        <Route path="/parsers/new-unstructured">
          <ProtectedRoute>
            <NewUnstructuredParserPage />
          </ProtectedRoute>
        </Route>
        <Route path="/parsers/new">
          <ProtectedRoute>
            <NewParserPage />
          </ProtectedRoute>
        </Route>
        <Route path="/test-dataset/file/:fileId">
          <ProtectedRoute>
            <TestFileViewPage />
          </ProtectedRoute>
        </Route>

        {/* Standard pages with AppLayout */}
        <Route path="/">
          <ProtectedRoute>
            <AppLayout>
              <DashboardPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/quick-setup">
          <ProtectedRoute>
            <AppLayout>
              <QuickSetup />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/quick-setup-2">
          <ProtectedRoute>
            <AppLayout>
              <QuickSetup2 />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors">
          <ProtectedRoute>
            <AppLayout>
              <ImportConnectorsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors/new-s3">
          <ProtectedRoute>
            <AppLayout>
              <NewS3ConnectorPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors/new-gcs">
          <ProtectedRoute>
            <AppLayout>
              <NewGCSConnectorPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors/new-azure">
          <ProtectedRoute>
            <AppLayout>
              <NewAzureConnectorPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors/new-fileshare">
          <ProtectedRoute>
            <AppLayout>
              <NewFileShareConnectorPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors/new-google-drive">
          <ProtectedRoute>
            <AppLayout>
              <NewGoogleDriveConnectorPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/import-connectors/new-file-upload">
          <ProtectedRoute>
            <AppLayout>
              <NewFileUploadConnectorPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/parsers">
          <ProtectedRoute>
            <AppLayout>
              <ParsersPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/textprocessing">
          <ProtectedRoute>
            <AppLayout>
              <TextprocessingPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/chunking">
          <ProtectedRoute>
            <AppLayout>
              <ChunkingPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/embedding">
          <ProtectedRoute>
            <AppLayout>
              <EmbeddingPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/entity-extraction">
          <ProtectedRoute>
            <AppLayout>
              <EntityExtractionPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/classification">
          <ProtectedRoute>
            <AppLayout>
              <ClassificationPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/export">
          <ProtectedRoute>
            <AppLayout>
              <ExportPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/test-dataset">
          <ProtectedRoute>
            <AppLayout>
              <TestDataSetPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/create-pipeline">
          <ProtectedRoute>
            <AppLayout>
              <VectorPipelinesPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/pipeline-designer">
          <ProtectedRoute>
            <AppLayout>
              <PipelineDesigner />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/new-process-designer">
          <ProtectedRoute>
            <NewProcessDesigner />
          </ProtectedRoute>
        </Route>
        <Route path="/process-jobs">
          <ProtectedRoute>
            <AppLayout>
              <ProcessJobsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/api">
          <ProtectedRoute>
            <AppLayout>
              <ApiPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/api-logs">
          <ProtectedRoute>
            <AppLayout>
              <ApiLogsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/api-metrics">
          <ProtectedRoute>
            <AppLayout>
              <ApiMetricsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/test-api-metrics">
          <ProtectedRoute>
            <AppLayout>
              <TestAPIMetricsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/profileevaluation">
          <ProtectedRoute>
            <AppLayout>
              <EvaluationSingleNewPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/evaluation-metrics">
          <ProtectedRoute>
            <AppLayout>
              <EvaluationMetricsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/rtg">
          <ProtectedRoute>
            <AppLayout>
              <RTGPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/chat-with-ck/admin">
          <ProtectedRoute allowedRoles={["admin"]}>
            <AppLayout>
              <ChatAdminPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/chat-with-ck">
          <ProtectedRoute>
            <AppLayout>
              <ChatWithCKPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/workflow-designer">
          <ProtectedRoute>
            <AppLayout>
              <WorkflowListPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/workflow-designer/canvas">
          <ProtectedRoute>
            <WorkflowDesignerPage />
          </ProtectedRoute>
        </Route>
        <Route path="/workflow-designer/runs">
          <ProtectedRoute>
            <AppLayout>
              <WorkflowRunsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/guardrails">
          <Redirect to="/guardrails/policies" />
        </Route>
        <Route path="/guardrails/*">
          <ProtectedRoute>
            <AppLayout>
              <GuardrailsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/costing">
          <ProtectedRoute allowedRoles={["admin"]}>
            <AppLayout>
              <CostingPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/create-api">
          <ProtectedRoute>
            <AppLayout>
              <CreateApiPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/test-api">
          <ProtectedRoute>
            <AppLayout>
              <TestApiPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/api/manage-new">
          <ProtectedRoute>
            <AppLayout>
              <ManageApisNewPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/evaluation-metrics-new">
          <ProtectedRoute>
            <AppLayout>
              <EvaluationMetricsNewPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/api/manage-new/create">
          <ProtectedRoute>
            <AppLayout>
              <CreateAPIFormPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/redesign-api">
          <ProtectedRoute>
            <AppLayout>
              <RedesignApiPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/test-parser">
          <ProtectedRoute>
            <AppLayout>
              <TestParserPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/help">
          <ProtectedRoute>
            <AppLayout fullBleed>
              <HelpGuidePage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/system-settings/health-report">
          <ProtectedRoute>
            <AppLayout>
              <HealthReportPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route path="/system-settings/connectors">
          <ProtectedRoute>
            <AppLayout>
              <ConnectorsPage />
            </AppLayout>
          </ProtectedRoute>
        </Route>
        <Route>
          <NotFound />
        </Route>
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
        <PrivacyConsentProvider>
        <CapabilitiesProvider>
          <ThemeProvider
            defaultTheme="material"
            storageKey="context-craft-theme"
          >
            <LayoutPreferenceProvider>
              <TooltipProvider>
                {/* Skip-to-content link for keyboard/screen-reader users */}
                <a
                  href="#main-content"
                  className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[9999] focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:font-medium"
                >
                  Skip to main content
                </a>
                <Toaster />
                <ContextMenuGuard />
                <SessionExpiredRedirectHandler />
                {/* First-login gates, in order: consent → security questions → password. */}
                <ConsentModal />
                <SecurityQuestionsDialog />
                <ForcePasswordChangeDialog />
                <PrivacyNoticeModal />
                <EnvironmentBadge />
                <Router />
              </TooltipProvider>
            </LayoutPreferenceProvider>
          </ThemeProvider>
        </CapabilitiesProvider>
        </PrivacyConsentProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
