import { lazy, Suspense } from 'react';
import { Route, Routes, Link, Navigate, useParams } from 'react-router-dom';
import { TopBar } from './ui';
import { useAuth } from './auth';
import { StoreProvider } from './store';
import { SharedSync } from './shared/sync';
import AuthPage from './pages/Auth';
import Setup from './pages/Setup';
import Home from './pages/Home';
import Friends from './pages/Friends';
import ProjectLayout, { Overview } from './pages/Project';
import Modules from './pages/Modules';
import Planner from './pages/Planner';
import Files from './pages/Files';
import Minis from './pages/Minis';
import Groups from './pages/Groups';
import Timeline from './pages/Timeline';
import Links from './pages/Links';
import Roadmap from './pages/Roadmap';
import Sprint from './pages/Sprint';
import Reflections from './pages/Reflections';
import Code from './pages/Code';
const DocPage = lazy(() => import('./pages/Doc'));

export default function App() {
  const { status, user, profile } = useAuth();
  if (status === 'loading') return <div className="empty" style={{ margin: 40 }}>Loading…</div>;
  if (status === 'out' || !user) return <AuthPage />;
  if (!profile?.setupDone) return <Setup />;
  return (
    <StoreProvider key={user.id} userId={user.id} profile={{ name: profile.name, tagline: profile.bio, city: profile.city, username: profile.username ?? undefined }}>
      <SharedSync myId={user.id} />
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  return (
    <div className="wrap">
      <TopBar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/groups" element={<Groups />} />
        <Route path="/p/:pid" element={<ProjectLayout />}>
          <Route index element={<Overview />} />
          <Route path="modules" element={<Modules />} />
          <Route path="timeline" element={<Timeline />} />
          <Route path="links" element={<Links />} />
          <Route path="roadmap" element={<Roadmap />} />
          <Route path="sprint" element={<Sprint />} />
          <Route path="planner" element={<Planner />} />
          <Route path="files" element={<Files />} />
          <Route path="mini" element={<Minis />} />
          <Route path="discussion" element={<ToGroup />} />
          <Route path="reflections" element={<Reflections />} />
          <Route path="code" element={<Code />} />
          <Route path="doc" element={<Suspense fallback={<span className="muted">Loading editor…</span>}><DocPage /></Suspense>} />
          <Route path="doc/:docId" element={<Suspense fallback={<span className="muted">Loading editor…</span>}><DocPage /></Suspense>} />
        </Route>
        <Route path="*" element={<div className="empty">Page not found. <Link to="/" style={{ textDecoration: 'underline' }}>Go home</Link></div>} />
      </Routes>
    </div>
  );
}

function ToGroup() {
  const { pid } = useParams();
  return <Navigate to={`/groups?g=${pid}`} replace />;
}
