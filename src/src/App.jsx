import React, { useState, useEffect, useContext, useRef } from "react";
import {
  Route,
  Outlet,
  useLocation,
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
} from "react-router-dom";
import { useSelector } from "react-redux";
import AppContext from "./AppContext";
import { useRybbit } from "./RybbitContext";
import {
  useCanReadAllCopilot,
  useCanReadOwnCopilot,
} from "./state/remote/queries/copilot";
import { useOnePasswordLink } from "./state/remote/queries/onepassword";

import FrontPage from "./pages/frontpage";
import TopicsPage from "./pages/topics";
import CapabilitiesPage from "./pages/capabilities";
import CapabilityDetailsPage from "./pages/capabilities/details";
import CapabilityCriticalityPage from "./pages/capabilities/criticality";
import CapabilitySelfAssessmentsPage from "./pages/capabilities/SelfAssessments";
import ECRPage from "./pages/ecr";
import ServicesPage from "./pages/services";
import ServiceDetailsPage from "./pages/services/ServiceDetailsPage";
import StatisticsPage from "./pages/statistics";
import CopilotPage from "./pages/copilot";
import OnePasswordPage from "./pages/onepassword";
import ReleaseNotes from "./pages/release-notes";
import AuthTemplate from "./auth/AuthTemplate";
import ReleaseNotesCreate from "./pages/release-notes/create";
import ReleaseNotesManage from "./pages/release-notes/manage";
import ReleaseNotesEdit from "./pages/release-notes/edit";
import ReleaseNotesView from "./pages/release-notes/view";
import EventsPage from "./pages/events";
import EventView from "./pages/events/view";
import NewsPage from "./pages/news";
import NewsView from "./pages/news/view";
import NewsEditorPage from "./pages/news/edit";
import EventEditorPage from "./pages/events/edit";
import CompliancePage from "./pages/compliance";
import CostCentreComplianceDetailPage from "./pages/compliance/cost-centre-detail";
import RequirementsCompliancePage from "./pages/compliance/requirements";
import RequirementComplianceDetailPage from "./pages/compliance/requirement-detail";
import RbacViewerPage from "./pages/admin/rbac";
import PermissionMatrixPage from "./pages/rbac";
import UserInspectorPage from "./pages/admin/rbac/user";
import RbacManagePage from "./pages/admin/rbac/manage";
import RbacAssignmentsPage from "./pages/admin/rbac/assignments";
import GrantableRolesPage from "./pages/admin/rbac/grantable-roles";
import TopicExplorerPage from "./pages/admin/topics";
import CapabilityAdminDetailPage from "./pages/admin/capabilities/detail";
import BulkMetadataPage from "./pages/admin/capabilities/metadata";
import EcrSyncDashboardPage from "./pages/admin/ecr";
import PlatformMetricsDashboardPage from "./pages/admin/metrics";
import CopilotAdminPage from "./pages/admin/copilot";
import JsonSchemaEditorPage from "./pages/admin/json-schema";
import EmailCampaignsPage from "./pages/admin/email-campaigns";
import EmailCampaignEditor from "./pages/admin/email-campaigns/editor";
import EmailCampaignDetail from "./pages/admin/email-campaigns/detail";
import Sidebar from "./components/Sidebar/Sidebar";
import TopBar from "./components/TopBar/TopBar";
import { TopBarActionsProvider } from "./components/TopBar/TopBarActionsContext";
import { WhatsNewProvider } from "./whatsNew/WhatsNewContext";
import { WhatsNewListModal } from "./whatsNew/WhatsNewListModal";
import { WhatsNewBanner } from "./whatsNew/WhatsNewBanner";

function PageTransition({ children }) {
  return <div className="animate-fade-up">{children}</div>;
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("ErrorBoundary caught:", error, info.componentStack);
    try {
      const rb = typeof window !== "undefined" ? window.rybbit : null;
      if (rb && typeof rb.event === "function") {
        rb.event("error:boundary:hit", {
          route: this.props.route,
          message: error && error.message ? String(error.message) : "",
        });
      }
    } catch (e) {
      // analytics must never break the UI
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: "2rem" }}>
          <p>
            Oh no! Something went wrong while loading the page. You can try{" "}
            <button
              onClick={() => window.location.reload()}
              className="text-action underline cursor-pointer bg-transparent border-none p-0 font-inherit"
            >
              refreshing the page
            </button>{" "}
            to resolve the issue.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage() {
  return (
    <div className="px-5 md:px-8 py-16 text-center">
      <div className="font-mono text-[0.6875rem] font-semibold tracking-[0.15em] uppercase text-[#0e7cc1] dark:text-[#60a5fa] mb-3">
        // 404
      </div>
      <h1 className="text-[2rem] font-bold text-[#002b45] dark:text-[#e2e8f0] mb-2">
        Page not found
      </h1>
    </div>
  );
}

function AuthEventTracker() {
  const { trackEvent } = useRybbit();
  const authState = useSelector((s) => s.auth);
  const prevRef = useRef({
    initialLoadFinished: false,
    isSignedIn: false,
    isSessionActive: false,
  });

  useEffect(() => {
    const prev = prevRef.current;
    if (authState.initialLoadFinished) {
      if (!prev.isSignedIn && authState.isSignedIn) {
        trackEvent("auth:session:signed-in", { method: "msal" });
      }
      if (prev.isSignedIn && !authState.isSignedIn) {
        trackEvent("auth:session:signed-out");
      }
      if (prev.isSessionActive && !authState.isSessionActive) {
        trackEvent("auth:session:expired");
      }
    }
    prevRef.current = {
      initialLoadFinished: authState.initialLoadFinished,
      isSignedIn: authState.isSignedIn,
      isSessionActive: authState.isSessionActive,
    };
  }, [
    authState.initialLoadFinished,
    authState.isSignedIn,
    authState.isSessionActive,
    trackEvent,
  ]);

  return null;
}

function Layout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useContext(AppContext);
  const { trackEvent } = useRybbit();

  const openMobileDrawer = () => {
    setMobileOpen(true);
    trackEvent("nav:mobile-drawer:toggled", { open: true });
  };

  const closeMobileDrawer = () => {
    setMobileOpen(false);
    trackEvent("nav:mobile-drawer:toggled", { open: false });
  };

  const isAdminRoute = location.pathname.startsWith("/admin");
  // Gated by copilot/read-all below instead of the cloud.engineer role.
  const isCopilotAdminRoute =
    location.pathname === "/admin/copilot" ||
    location.pathname.startsWith("/admin/copilot/");
  const isRoleGatedAdminRoute = isAdminRoute && !isCopilotAdminRoute;
  const userLoaded =
    user?.isAuthenticated === true && user?.roles !== undefined;
  const isCloudEngineer =
    userLoaded &&
    Array.isArray(user.roles) &&
    user.roles.some((r) => /^\s*cloud\.engineer\s*$/i.test(r));
  const showAdminGuard =
    isRoleGatedAdminRoute && userLoaded && !isCloudEngineer;
  const showAdminLoader = isRoleGatedAdminRoute && !userLoaded;

  const { isDenied: isCopilotDenied, isFetched: isCopilotAccessFetched } =
    useCanReadOwnCopilot();
  const {
    isDenied: isCopilotAdminDenied,
    isFetched: isCopilotAdminAccessFetched,
  } = useCanReadAllCopilot();
  const isCopilotRoute =
    location.pathname === "/copilot" ||
    location.pathname.startsWith("/copilot/");
  const showCopilotGuard =
    (isCopilotRoute && isCopilotDenied) ||
    (isCopilotAdminRoute && isCopilotAdminDenied);
  const showCopilotLoader =
    (isCopilotRoute && !isCopilotAccessFetched) ||
    (isCopilotAdminRoute && !isCopilotAdminAccessFetched);

  // /me links the page only with onepassword/recover-own and op-mgmt configured.
  const onePasswordLink = useOnePasswordLink();
  const isOnePasswordRoute = location.pathname === "/onepassword";
  // A failed /me renders the page, which reports the failure, rather than 404.
  const showOnePasswordGuard =
    isOnePasswordRoute &&
    onePasswordLink.isFetched &&
    !onePasswordLink.meFailed &&
    !onePasswordLink.href;
  const showOnePasswordLoader =
    isOnePasswordRoute && !onePasswordLink.isFetched;

  const showGuardLoader =
    showAdminLoader || showCopilotLoader || showOnePasswordLoader;
  const showGuardNotFound =
    showAdminGuard || showCopilotGuard || showOnePasswordGuard;

  // Close mobile sidebar on navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Allow tours / other components to open the mobile sidebar imperatively.
  useEffect(() => {
    const handler = () => setMobileOpen(true);
    window.addEventListener("ssu:open-sidebar", handler);
    return () => window.removeEventListener("ssu:open-sidebar", handler);
  }, []);

  return (
    <>
      <AuthEventTracker />
      <AuthTemplate>
        <WhatsNewProvider>
          <TopBarActionsProvider>
            <div className="flex min-h-[var(--ssu-vh)] bg-surface-muted">
              <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:top-4 focus:left-4 focus:px-4 focus:py-2 focus:bg-[#002b45] focus:text-white focus:rounded-[5px] focus:text-sm focus:no-underline"
              >
                Skip to main content
              </a>
              {/* Mobile backdrop */}
              <div
                className={`fixed inset-0 bg-black/40 z-40 md:hidden transition-opacity duration-200 ${
                  mobileOpen ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
                onClick={closeMobileDrawer}
                aria-hidden="true"
              />
              <Sidebar mobileOpen={mobileOpen} onClose={closeMobileDrawer} />
              <div className="flex flex-col flex-1 min-w-0">
                <TopBar onMenuOpen={openMobileDrawer} menuOpen={mobileOpen} />
                <main
                  id="main-content"
                  className="flex-1 bg-surface-muted overflow-x-clip"
                >
                  <WhatsNewBanner />
                  {isAdminRoute && isCloudEngineer && (
                    <div className="flex items-center gap-2 px-5 md:px-8 py-2 bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-800/40 text-amber-700 dark:text-amber-400 text-[0.75rem] font-mono font-semibold tracking-[0.12em]">
                      <span aria-hidden="true">⚠</span>
                      WORK IN PROGRESS - This section is under active
                      development and may change without notice.
                    </div>
                  )}
                  {showGuardLoader ? null : showGuardNotFound ? (
                    <NotFoundPage />
                  ) : (
                    <ErrorBoundary
                      key={location.pathname}
                      route={location.pathname}
                    >
                      <PageTransition>
                        <Outlet />
                      </PageTransition>
                    </ErrorBoundary>
                  )}
                </main>
              </div>
            </div>
            <WhatsNewListModal />
          </TopBarActionsProvider>
        </WhatsNewProvider>
      </AuthTemplate>
    </>
  );
}

const router = createBrowserRouter(
  createRoutesFromElements(
    <Route path="/" element={<Layout />}>
      <Route index element={<FrontPage />} />
      <Route path="topics" element={<TopicsPage />} />
      <Route path="capabilities" element={<CapabilitiesPage />} />
      <Route path="ecr" element={<ECRPage />} />
      <Route path="services" element={<ServicesPage />} />
      <Route
        path="services/:cluster/:namespace/:name"
        element={<ServiceDetailsPage />}
      />
      <Route path="statistics" element={<StatisticsPage />} />
      <Route path="copilot" element={<CopilotPage />} />
      <Route path="onepassword" element={<OnePasswordPage />} />
      <Route path="release-notes" element={<ReleaseNotes />} />
      <Route path="release-notes/create" element={<ReleaseNotesCreate />} />
      <Route path="release-notes/manage" element={<ReleaseNotesManage />} />
      <Route path="release-notes/edit/:id" element={<ReleaseNotesEdit />} />
      <Route path="release-notes/v/:id" element={<ReleaseNotesView />} />
      <Route
        path="capabilities/criticality"
        element={<CapabilityCriticalityPage />}
      />
      <Route
        path="capabilities/selfassessments"
        element={<CapabilitySelfAssessmentsPage />}
      />
      <Route path="capabilities/:id" element={<CapabilityDetailsPage />} />
      <Route path="events" element={<EventsPage />} />
      <Route path="events/v/:id" element={<EventView />} />
      <Route path="events/create" element={<EventEditorPage />} />
      <Route path="events/edit/:id" element={<EventEditorPage />} />
      <Route path="news" element={<NewsPage />} />
      <Route path="news/v/:id" element={<NewsView />} />
      <Route path="news/create" element={<NewsEditorPage />} />
      <Route path="news/edit/:id" element={<NewsEditorPage />} />
      <Route path="compliance" element={<CompliancePage />} />
      <Route
        path="compliance/cost-centres/:id"
        element={<CostCentreComplianceDetailPage />}
      />
      <Route
        path="compliance/requirements"
        element={<RequirementsCompliancePage />}
      />
      <Route
        path="compliance/requirements/:id"
        element={<RequirementComplianceDetailPage />}
      />
      <Route path="rbac/permissions" element={<PermissionMatrixPage />} />
      <Route path="admin/rbac" element={<RbacViewerPage />} />
      <Route path="admin/rbac/user" element={<UserInspectorPage />} />
      <Route path="admin/rbac/manage" element={<RbacManagePage />} />
      <Route path="admin/rbac/assignments" element={<RbacAssignmentsPage />} />
      <Route
        path="admin/rbac/grantable-roles"
        element={<GrantableRolesPage />}
      />
      <Route
        path="admin/capabilities/:id"
        element={<CapabilityAdminDetailPage />}
      />
      <Route path="admin/topics" element={<TopicExplorerPage />} />
      <Route
        path="admin/capabilities/metadata"
        element={<BulkMetadataPage />}
      />
      <Route path="admin/ecr" element={<EcrSyncDashboardPage />} />
      <Route path="admin/metrics" element={<PlatformMetricsDashboardPage />} />
      <Route path="admin/copilot" element={<CopilotAdminPage />} />
      <Route path="admin/json-schema" element={<JsonSchemaEditorPage />} />
      <Route path="admin/email-campaigns" element={<EmailCampaignsPage />} />
      <Route
        path="admin/email-campaigns/create"
        element={<EmailCampaignEditor />}
      />
      <Route
        path="admin/email-campaigns/edit/:id"
        element={<EmailCampaignEditor />}
      />
      <Route
        path="admin/email-campaigns/:id"
        element={<EmailCampaignDetail />}
      />
      <Route path="*" element={<NotFoundPage />} />
    </Route>,
  ),
  { basename: process.env.PUBLIC_URL || undefined },
);

export default function App() {
  return <RouterProvider router={router} />;
}
