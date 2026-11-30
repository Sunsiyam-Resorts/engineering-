import { lazy, Suspense } from "react";
const NotificationAdministration = lazy(
  () => import("./pages/engineering/NotificationAdministration"),
);
const Utilities=lazy(()=>import("./pages/engineering/Utilities"));
import ToolCategories from "./pages/engineering/ToolCategories";
import Staff from "./pages/engineering/Staff";
import StaffDetail from "./pages/engineering/StaffDetail";
import Attention from "./pages/engineering/Attention";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { Shell } from "./components/Shell";
import Login from "./pages/Login";
import Dashboard from "./pages/engineering/Dashboard";
import WorkOrders from "./pages/engineering/WorkOrders";
import WorkOrderDetail from "./pages/engineering/WorkOrderDetail";
import Tools from "./pages/engineering/Tools";
import ToolDetail from "./pages/engineering/ToolDetail";
import Notifications from "./pages/engineering/Notifications";
import MyWork from "./pages/engineering/MyWork";
import AssetDetail from "./pages/engineering/AssetDetail";
import Assets from "./pages/engineering/Assets";
import Maintenance from "./pages/engineering/Maintenance";
function Protected({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session?.user)
    return (
      <Navigate
        to={
          "/login?returnTo=" +
          encodeURIComponent(
            location.pathname + location.search + location.hash,
          )
        }
        replace
      />
    );
  return children;
}
function Content() {
  const { loading, error, session, refresh } = useAuth();
  const location = useLocation();
  const requested = new URLSearchParams(location.search).get("returnTo");
  const returnTo =
    requested &&
    /^\/(?:assets|work-orders|staff|utilities)(?:\/[a-f0-9-]{36})?(?:[?#].*)?$/i.test(
      requested,
    )
      ? requested
      : requested &&
          /^\/administration(?:\/(?:notifications|telegram|whatsapp|tool-categories))?(?:[?#].*)?$/.test(
            requested,
          )
        ? requested
        : null;
  return (
    <Shell>
      {loading ? (
        <p role="status" className="py-20">
          Checking your secure session…
        </p>
      ) : error ? (
        <div className="mx-auto my-16 max-w-md rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-semibold">Unable to connect</h1>
          <p role="alert" className="mt-3 text-sm leading-6 text-slate-600">
            {error}
          </p>
          <button className="button mt-6 w-full" onClick={() => void refresh()}>
            Try again <span aria-hidden="true">↻</span>
          </button>
        </div>
      ) : (
        <Routes>
          <Route path="/utilities" element={<Protected><Suspense fallback={<p role="status">Loading utility readings…</p>}><Utilities /></Suspense></Protected>} />
          <Route path="/administration/tool-categories" element={<Protected><ToolCategories /></Protected>} />
          <Route
            path="/administration"
            element={
              <Protected>
                <Navigate to="/staff" replace />
              </Protected>
            }
          />
          <Route
            path="/administration/notifications"
            element={
              <Protected>
                <Suspense
                  fallback={<p role="status">Loading notification settings…</p>}
                >
                  <NotificationAdministration />
                </Suspense>
              </Protected>
            }
          />
          <Route
            path="/administration/telegram"
            element={
              <Protected>
                <Navigate
                  to="/administration/notifications?channel=telegram"
                  replace
                />
              </Protected>
            }
          />
          <Route
            path="/administration/whatsapp"
            element={
              <Protected>
                <Navigate
                  to="/administration/notifications?channel=whatsapp"
                  replace
                />
              </Protected>
            }
          />
          <Route
            path="/"
            element={
              session?.user ? (
                <Navigate
                  to={
                    returnTo ??
                    (session.user?.role === "ADMIN" ? "/dashboard" : "/my-work")
                  }
                  replace
                />
              ) : (
                <Login />
              )
            }
          />
          <Route
            path="/login"
            element={
              session?.user ? (
                <Navigate
                  to={
                    (returnTo ??
                        (session.user?.role === "ADMIN"
                          ? "/dashboard"
                          : "/my-work"))
                  }
                  replace
                />
              ) : (
                <Login />
              )
            }
          />
          <Route
            path="/staff"
            element={
              <Protected>
                <Staff />
              </Protected>
            }
          />
          <Route
            path="/staff/:id"
            element={
              <Protected>
                <StaffDetail />
              </Protected>
            }
          />
          <Route
            path="/attention"
            element={
              <Protected>
                <Attention />
              </Protected>
            }
          />
          <Route
            path="/my-work"
            element={
              <Protected>
                <MyWork />
              </Protected>
            }
          />
          <Route
            path="/assets/:id"
            element={
              <Protected>
                <AssetDetail />
              </Protected>
            }
          />
          <Route
            path="/notifications"
            element={
              <Protected>
                <Notifications />
              </Protected>
            }
          />
          <Route
            path="/dashboard"
            element={
              <Protected>
                <Dashboard />
              </Protected>
            }
          />
          <Route
            path="/work-orders"
            element={
              <Protected>
                <WorkOrders />
              </Protected>
            }
          />
          <Route
            path="/work-orders/:id"
            element={
              <Protected>
                <WorkOrderDetail />
              </Protected>
            }
          />
          <Route
            path="/maintenance"
            element={
              <Protected>
                <Maintenance />
              </Protected>
            }
          />
          <Route
            path="/assets"
            element={
              <Protected>
                <Assets />
              </Protected>
            }
          />
          <Route
            path="/tools"
            element={
              <Protected>
                <Tools />
              </Protected>
            }
          />
          <Route
            path="/tools/:id"
            element={
              <Protected>
                <ToolDetail />
              </Protected>
            }
          />
          <Route
            path="*"
            element={
              <div className="py-20">
                Page not found.{" "}
                <Link className="underline" to="/">
                  Return to the workspace
                </Link>
              </div>
            }
          />
        </Routes>
      )}
    </Shell>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Content />
      </AuthProvider>
    </BrowserRouter>
  );
}
