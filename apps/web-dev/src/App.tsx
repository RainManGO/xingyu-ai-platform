import { Route, Routes } from 'react-router-dom';
import { NoAccess } from '@xingyu/ui';
import { RequireDevPermission } from './auth';
import { Layout } from './Layout';
import { HomePage } from './pages/HomePage';
import { SessionDetailPage } from './pages/SessionDetailPage';
import { ModelConfigsPage } from './pages/ModelConfigsPage';
import {
  SettingsPage, PersonalSettingsPage, SystemSettingsPage,
} from './pages/SettingsPage';
import {
  AppsPage, AppDetailPage, AdminUsersPage, AdminRolesPage, AdminCapabilitiesPage,
  AdminAuditPage, AdminSessionsPage, AdminTodosPage, AdminFilesPage,
} from './pages/AdminPages';

/** 开发端路由表（W1-25 裁定 Q1–Q3）：所有路径在 BrowserRouter basename="/dev" 之下。 */
export default function App() {
  return (
    <RequireDevPermission>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/sessions/:id" element={<SessionDetailPage />} />
          <Route path="/review/:id" element={<SessionDetailPage />} />
          <Route path="/apps" element={<AppsPage />} />
          <Route path="/apps/:key" element={<AppDetailPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/roles" element={<AdminRolesPage />} />
          <Route path="/admin/capabilities" element={<AdminCapabilitiesPage />} />
          <Route path="/admin/audit" element={<AdminAuditPage />} />
          <Route path="/admin/sessions" element={<AdminSessionsPage />} />
          <Route path="/admin/todos" element={<AdminTodosPage />} />
          <Route path="/admin/files" element={<AdminFilesPage />} />
          <Route path="/settings" element={<SettingsPage />}>
            <Route index element={<PersonalSettingsPage />} />
            <Route path="models" element={<ModelConfigsPage />} />
            <Route path="system" element={<SystemSettingsPage />} />
          </Route>
          <Route path="*" element={
            <NoAccess title="页面不存在" description="未匹配到开发工作台页面。" backHref="/dev/" backLabel="返回工作台" />
          } />
        </Routes>
      </Layout>
    </RequireDevPermission>
  );
}
