import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider, useLocation, useSearchParams } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { config as faConfig } from "@fortawesome/fontawesome-svg-core";
import "./index.css";

// Font-Awesome-CSS kommt oben aus dem Paket (mitgebaut), nicht zur Laufzeit eingefügt
faConfig.autoAddCss = false;
import { AppLayout } from "./components/AppLayout.tsx";
import { GroupDetailPage } from "./pages/GroupDetailPage.tsx";
import { GroupsPage } from "./pages/GroupsPage.tsx";
import { InvitePage } from "./pages/InvitePage.tsx";
import { ChildSettingsPage } from "./pages/ChildSettingsPage.tsx";
import { HandoverPage } from "./pages/HandoverPage.tsx";
import { EventsPage } from "./pages/EventsPage.tsx";
import { EventDetailPage } from "./pages/EventDetailPage.tsx";
import { AccountPage } from "./pages/AccountPage.tsx";
import { SharePage } from "./pages/SharePage.tsx";
import { NotificationsPage } from "./pages/NotificationsPage.tsx";
import { AdminPage } from "./pages/AdminPage.tsx";
import { ReservationsPage } from "./pages/ReservationsPage.tsx";
import { WishlistViewPage } from "./pages/WishlistViewPage.tsx";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { StartPage } from "./pages/StartPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { RegisterPage } from "./pages/RegisterPage.tsx";
import { UnsubscribePage } from "./pages/UnsubscribePage.tsx";
import { ResetPasswordPage } from "./pages/ResetPasswordPage.tsx";
import { useMe } from "./lib/use-me.ts";
import { isFirstLoad } from "./lib/query.ts";
import { ApiError } from "./lib/api.ts";
import { safeRedirect } from "./lib/auth-client.ts";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });

/** Leitet nicht angemeldete Benutzer zur Anmeldung um. */
function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const { data, error } = me;
  const location = useLocation();
  if (isFirstLoad(me)) return <div className="p-8 text-center text-stone-500">Lädt …</div>;
  // Nur bei fehlender Sitzung abmelden; ein kurzer Netzfehler beim Neuladen (z. B. nach dem
  // Zurückkehren in die App) darf die Seite samt Eingaben nicht wegwerfen.
  if (!data || (error instanceof ApiError && error.status === 401)) {
    const here = location.pathname + location.search;
    return <Navigate to={here === "/" ? "/anmelden" : `/anmelden?weiter=${encodeURIComponent(here)}`} replace />;
  }
  return children;
}

/** Bereits angemeldete Benutzer brauchen die Anmeldeseiten nicht. */
function GuestOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  const { data } = me;
  const [params] = useSearchParams();
  if (isFirstLoad(me)) return null;
  if (data) return <Navigate to={safeRedirect(params.get("weiter"))} replace />;
  return children;
}

const router = createBrowserRouter([
  { path: "/anmelden", element: <GuestOnly><LoginPage /></GuestOnly> },
  { path: "/registrieren", element: <GuestOnly><RegisterPage /></GuestOnly> },
  { path: "/einladung/:token", element: <InvitePage /> },
  { path: "/uebergabe/:token", element: <HandoverPage /> },
  { path: "/teilen/:token", element: <SharePage /> },
  // System-Administration: bewusst nirgends verlinkt, eigene Anmeldung
  { path: "/admin", element: <AdminPage /> },
  { path: "/passwort-vergessen", element: <ForgotPasswordPage /> },
  { path: "/passwort-zuruecksetzen", element: <ResetPasswordPage /> },
  { path: "/abmelden", element: <UnsubscribePage /> },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { path: "/", element: <StartPage /> },
      { path: "/liste", element: <HomePage /> },
      { path: "/gruppen", element: <GroupsPage /> },
      { path: "/gruppen/:groupId", element: <GroupDetailPage /> },
      { path: "/reservierungen", element: <ReservationsPage /> },
      { path: "/liste/:profileId", element: <WishlistViewPage /> },
      { path: "/kinder/:profileId", element: <ChildSettingsPage /> },
      { path: "/benachrichtigungen", element: <NotificationsPage /> },
      { path: "/events", element: <EventsPage /> },
      { path: "/events/:eventId", element: <EventDetailPage /> },
      { path: "/konto", element: <AccountPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
