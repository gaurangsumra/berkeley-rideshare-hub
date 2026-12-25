import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, useNavigationType } from "react-router-dom";
import { BackendNotice } from "@/components/BackendNotice";
import { BerkeleyOnly, MembersOnly } from "@/components/MembersOnly";
import { isDemoMode } from "@/demo/mode";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Events from "./pages/Events";

// The first screens load at once; the rest arrive when they are opened.
const Onboarding = lazy(() => import("./pages/Onboarding"));
const MyRides = lazy(() => import("./pages/MyRides"));
const Profile = lazy(() => import("./pages/Profile"));
const EventDetail = lazy(() => import("./pages/EventDetail"));
const RideDetail = lazy(() => import("./pages/RideDetail"));
const UserProfile = lazy(() => import("./pages/UserProfile"));
const Notifications = lazy(() => import("./pages/Notifications"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Admin = lazy(() => import("./pages/Admin"));
const HaasEventDetail = lazy(() => import("./pages/HaasEventDetail"));
const NotFound = lazy(() => import("./pages/NotFound"));
const DemoBar = lazy(() => import("./demo/DemoBar").then((m) => ({ default: m.DemoBar })));

const queryClient = new QueryClient();

/** Opens a page at the top. The browser restores the position on Back. */
const ScrollToTop = () => {
  const { pathname } = useLocation();
  const how = useNavigationType();
  useEffect(() => {
    if (how !== "POP") window.scrollTo(0, 0);
  }, [pathname, how]);
  return null;
};

const Loading = () => (
  <div className="flex min-h-screen items-center justify-center bg-background">
    <div className="animate-pulse text-muted-foreground">Loading...</div>
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ScrollToTop />
        {isDemoMode() ? (
          <Suspense fallback={<div className="h-11 bg-accent" />}>
            <DemoBar />
          </Suspense>
        ) : (
          <BackendNotice />
        )}
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route element={<MembersOnly />}>
              <Route element={<BerkeleyOnly />}>
                <Route path="/events" element={<Events />} />
                <Route path="/haas-events/:eventUid" element={<HaasEventDetail />} />
              </Route>
              <Route path="/events/:eventId" element={<EventDetail />} />
              <Route path="/rides/:rideId" element={<RideDetail />} />
              <Route path="/users/:userId" element={<UserProfile />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/my-rides" element={<MyRides />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/admin" element={<Admin />} />
            </Route>
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
