import { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { auth } from './lib/api';
import { useMe } from './lib/meta';
import { Shell } from './components/Shell';
import { Spinner } from './components/ui';
import Login from './pages/Login';
import Home from './pages/Home';
import ObjectList from './pages/ObjectList';
import RecordPage from './pages/RecordPage';
import Approvals from './pages/Approvals';
const Dashboards = lazy(() => import('./pages/Dashboards'));
const AdminHealth = lazy(() => import('./pages/admin/Health'));
const ObjectsAdmin = lazy(() => import('./pages/admin/Objects'));
const ObjectDesigner = lazy(() => import('./pages/admin/Designer'));
const RolesAdmin = lazy(() => import('./pages/admin/Roles'));
const UsersAdmin = lazy(() => import('./pages/admin/Users'));
const AuditExplorer = lazy(() => import('./pages/admin/Audit'));
const Automations = lazy(() => import('./pages/admin/Automations'));

function Protected() {
  const { data: me, isLoading, isError } = useMe();
  if (!auth.get() || isError) return <Navigate to="/login" replace />;
  if (isLoading || !me)
    return (
      <div className="h-full grid place-items-center">
        <Spinner className="size-8" />
      </div>
    );
  return <Shell />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Protected />}>
          <Route index element={<Home />} />
          <Route path="o/:api" element={<ObjectList />} />
          <Route path="o/:api/:id" element={<RecordPage />} />
          <Route path="approvals" element={<Approvals />} />
          <Route path="dashboards" element={<Dashboards />} />
          <Route path="admin" element={<AdminHealth />} />
          <Route path="admin/objects" element={<ObjectsAdmin />} />
          <Route path="admin/objects/:api" element={<ObjectDesigner />} />
          <Route path="admin/automations" element={<Automations />} />
          <Route path="admin/roles" element={<RolesAdmin />} />
          <Route path="admin/users" element={<UsersAdmin />} />
          <Route path="admin/audit" element={<AuditExplorer />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
