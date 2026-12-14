import { lazy, StrictMode, Suspense, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider, useLocation, useSearchParams } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { config as faConfig } from "@fortawesome/fontawesome-svg-core";
import "./index.css";

// Font-Awesome-CSS kommt oben aus dem Paket (mitgebaut), nicht zur Laufzeit eingefügt
faConfig.autoAddCss = false;
import { AppLayout } from "./components/AppLayout.tsx";
import { DialogHost } from "./components/Dialog.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { StartPage } from "./pages/StartPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { useMe } from "./lib/use-me.ts";
import { isFirstLoad } from "./lib/query.ts";
import { ApiError } from "./lib/api.ts";
import { safeRedirect } from "./lib/auth-client.ts";

/**
 * Seltener genutzte Seiten werden erst beim Aufruf nachgeladen, damit der erste Start schneller ist
 * (v. a. die Admin-Seite braucht sonst jeder mit). Start, Liste und Anmeldung bleiben im Hauptpaket.
 */
function lazyPage<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  const Page: ComponentType = lazy(() => load().then((m) => ({ default: m[name] as ComponentType })));
  return (
    <Suspense fallback={<div className="p-8 text-center text-stone-500">Lädt …</div>}>
      <Page />
    </Suspense>
  );
}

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
  { path: "/registrieren", element: <GuestOnly>{lazyPage(() => import("./pages/RegisterPage.tsx"), "RegisterPage")}</GuestOnly> },
  { path: "/einladung/:token", element: lazyPage(() => import("./pages/InvitePage.tsx"), "InvitePage") },
  { path: "/uebergabe/:token", element: lazyPage(() => import("./pages/HandoverPage.tsx"), "HandoverPage") },
  { path: "/teilen/:token", element: lazyPage(() => import("./pages/SharePage.tsx"), "SharePage") },
  // System-Administration: bewusst nirgends verlinkt, eigene Anmeldung
  { path: "/admin", element: lazyPage(() => import("./pages/AdminPage.tsx"), "AdminPage") },
  { path: "/passwort-vergessen", element: lazyPage(() => import("./pages/ForgotPasswordPage.tsx"), "ForgotPasswordPage") },
  { path: "/passwort-zuruecksetzen", element: lazyPage(() => import("./pages/ResetPasswordPage.tsx"), "ResetPasswordPage") },
  { path: "/abmelden", element: lazyPage(() => import("./pages/UnsubscribePage.tsx"), "UnsubscribePage") },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { path: "/", element: <StartPage /> },
      { path: "/liste", element: <HomePage /> },
      { path: "/gruppen", element: lazyPage(() => import("./pages/GroupsPage.tsx"), "GroupsPage") },
      { path: "/gruppen/:groupId", element: lazyPage(() => import("./pages/GroupDetailPage.tsx"), "GroupDetailPage") },
      { path: "/reservierungen", element: lazyPage(() => import("./pages/ReservationsPage.tsx"), "ReservationsPage") },
      { path: "/liste/:profileId", element: lazyPage(() => import("./pages/WishlistViewPage.tsx"), "WishlistViewPage") },
      { path: "/kinder/:profileId", element: lazyPage(() => import("./pages/ChildSettingsPage.tsx"), "ChildSettingsPage") },
      { path: "/benachrichtigungen", element: lazyPage(() => import("./pages/NotificationsPage.tsx"), "NotificationsPage") },
      { path: "/events", element: lazyPage(() => import("./pages/EventsPage.tsx"), "EventsPage") },
      { path: "/events/:eventId", element: lazyPage(() => import("./pages/EventDetailPage.tsx"), "EventDetailPage") },
      { path: "/konto", element: lazyPage(() => import("./pages/AccountPage.tsx"), "AccountPage") },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <DialogHost />
    </QueryClientProvider>
  </StrictMode>,
);
