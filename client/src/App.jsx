import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { AuthLayout } from './layouts/AuthLayout.jsx';
import { MainLayout } from './layouts/MainLayout.jsx';
import { EmptyState, ProtectedRoute } from './components/index.js';
import { Landing } from './pages/Landing.jsx';
import { Login } from './pages/Login.jsx';
import { Signup } from './pages/Signup.jsx';
import { ProfileOnboarding } from './pages/ProfileOnboarding.jsx';
import { Events } from './pages/Events.jsx';
import { EventDetail } from './pages/EventDetail.jsx';
import { PublicProfile } from './pages/PublicProfile.jsx';
import { ROLES } from './utils/constants.js';

function PhasePlaceholder({ title, description }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <EmptyState title={title} description={description} />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<Landing />} />

            <Route
              path="/onboarding"
              element={
                <ProtectedRoute allowedRoles={[ROLES.BUILDER]}>
                  <ProfileOnboarding />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={<Navigate to="/onboarding" replace />}
            />

            <Route
              path="/events"
              element={
                <ProtectedRoute>
                  <Events />
                </ProtectedRoute>
              }
            />
            <Route
              path="/events/:id"
              element={
                <ProtectedRoute>
                  <EventDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/events/:id/swipe"
              element={
                <ProtectedRoute allowedRoles={[ROLES.BUILDER]}>
                  <PhasePlaceholder
                    title="Swipe Deck"
                    description="Compatibility-ranked swipe deck will be enabled in Phase 3."
                  />
                </ProtectedRoute>
              }
            />

            <Route
              path="/u/:username"
              element={
                <ProtectedRoute>
                  <PublicProfile />
                </ProtectedRoute>
              }
            />

            <Route
              path="/discover"
              element={
                <ProtectedRoute allowedRoles={[ROLES.BUILDER]}>
                  <PhasePlaceholder
                    title="Discover Teammates"
                    description="Swipe deck and compatibility cards will be enabled in the next phase."
                  />
                </ProtectedRoute>
              }
            />
            <Route
              path="/matches"
              element={
                <ProtectedRoute allowedRoles={[ROLES.BUILDER]}>
                  <PhasePlaceholder
                    title="Your Matches"
                    description="Mutual matches and real-time chat will be enabled in the next phase."
                  />
                </ProtectedRoute>
              }
            />
            <Route
              path="/teams"
              element={
                <ProtectedRoute allowedRoles={[ROLES.BUILDER]}>
                  <PhasePlaceholder
                    title="Your Teams"
                    description="Team formation and open role listings will be enabled in the next phase."
                  />
                </ProtectedRoute>
              }
            />

            <Route
              path="/organiser/*"
              element={
                <ProtectedRoute allowedRoles={[ROLES.ORGANISER]}>
                  <PhasePlaceholder
                    title="Organiser Workspace"
                    description="Hackathon space management, stats, and announcements will be enabled in the next phase."
                  />
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin/*"
              element={
                <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                  <PhasePlaceholder
                    title="Admin Console"
                    description="Moderation, skills taxonomy, and organiser approvals will be enabled in the next phase."
                  />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
