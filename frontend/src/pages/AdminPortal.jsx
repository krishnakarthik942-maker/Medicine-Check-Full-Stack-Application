import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Pill,
  Database,
  Users,
  FileText,
  Activity,
  Settings,
  LogOut,
  Lock,
  ShieldCheck,
  Search,
  CheckCircle2,
  Clock,
  HelpCircle,
  ArrowLeft,
  Menu,
  X,
  Plus,
  Trash2,
  RefreshCw,
  Upload,
  RotateCcw,
  FileCheck2,
  History,
} from 'lucide-react';
import { API_BASE_URL, apiRequest } from '../services/api';

const NAV_ITEMS = [
  { id: 'dashboard', path: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'medicines', path: '/admin/medicines', label: 'Medicine Management', icon: Pill },
  { id: 'catalogue', path: '/admin/catalogue', label: 'Catalogue Management', icon: Database },
  { id: 'users', path: '/admin/users', label: 'User Management', icon: Users },
  { id: 'activity', path: '/admin/activity', label: 'Verification Activity', icon: FileCheck2 },
  { id: 'imports', path: '/admin/imports', label: 'Import History', icon: History },
  { id: 'audit', path: '/admin/audit', label: 'Audit Logs', icon: FileText },
  { id: 'health', path: '/admin/health', label: 'System Health', icon: Activity },
  { id: 'settings', path: '/admin/settings', label: 'Settings', icon: Settings },
];

function StatusBadge({ status }) {
  const map = {
    VERIFIED: 'bg-emerald-100 text-emerald-800',
    PROVISIONAL: 'bg-amber-100 text-amber-800',
    UNVERIFIED: 'bg-slate-200 text-slate-700',
    Operational: 'bg-emerald-100 text-emerald-800',
    Degraded: 'bg-amber-100 text-amber-800',
    Offline: 'bg-red-100 text-red-800',
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${map[status] || map.UNVERIFIED}`}>
      {(status === 'VERIFIED' || status === 'Operational') && <CheckCircle2 className="w-3 h-3" />}
      {(status === 'PROVISIONAL' || status === 'Degraded') && <Clock className="w-3 h-3" />}
      {(status === 'UNVERIFIED' || status === 'Offline') && <HelpCircle className="w-3 h-3" />}
      {status}
    </span>
  );
}

export default function AdminPortal({ initialPath = '/admin', onExitAdmin }) {
  const initialTabFromPath = () => {
    const found = NAV_ITEMS.find((n) => n.path === initialPath);
    return found ? found.id : 'dashboard';
  };

  const [token, setToken] = useState(() => sessionStorage.getItem('admin_token') || '');
  const [adminUser, setAdminUser] = useState(() => sessionStorage.getItem('admin_user') || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [activeTab, setActiveTab] = useState(initialTabFromPath);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiError, setApiError] = useState('');

  // Live data states
  const [dashboard, setDashboard] = useState(null);
  const [medSearch, setMedSearch] = useState('');
  const [ingFilter, setIngFilter] = useState('');
  const [strFilter, setStrFilter] = useState('');
  const [medPage, setMedPage] = useState(0);
  const [medicines, setMedicines] = useState([]);
  const [medTotal, setMedTotal] = useState(0);
  const [selectedMed, setSelectedMed] = useState(null);
  const [newMed, setNewMed] = useState({ brand_name: '', generic_name: '', active_ingredients: '', strength: '', dosage_form: 'Tablet', manufacturer: '' });
  const [showAddMed, setShowAddMed] = useState(false);

  const [catalogue, setCatalogue] = useState(null);
  const [csvFile, setCsvFile] = useState(null);
  const [usersData, setUsersData] = useState(null);
  const [newAdminUser, setNewAdminUser] = useState({ email: '', password: '' });
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditFilter, setAuditFilter] = useState('');
  const [healthData, setHealthData] = useState(null);
  const [settingsData, setSettingsData] = useState(null);
  const [activityLogs, setActivityLogs] = useState([]);
  const [importHistoryData, setImportHistoryData] = useState([]);

  const authHeaders = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const handleSessionExpiry = useCallback((err) => {
    const msg = String(err?.message || '');
    if (msg.includes('401') || msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('token') || msg.toLowerCase().includes('logged out')) {
      sessionStorage.removeItem('admin_token');
      sessionStorage.removeItem('admin_user');
      setToken('');
      setAdminUser('');
      setLoginError('Your admin session expired or was revoked. Please sign in again.');
      return true;
    }
    return false;
  }, []);

  const fetchTab = useCallback(async (tab) => {
    if (!token) return;
    setApiError('');
    try {
      const headers = authHeaders();
      if (tab === 'dashboard') {
        const d = await apiRequest('/api/admin/dashboard', { headers });
        setDashboard(d);
      } else if (tab === 'medicines') {
        const params = new URLSearchParams({
          limit: '25',
          offset: String(medPage * 25),
          q: medSearch,
          ingredient: ingFilter,
          strength: strFilter,
        });
        const m = await apiRequest(`/api/admin/medicines?${params.toString()}`, { headers });
        setMedicines(m.items || []);
        setMedTotal(m.total || 0);
      } else if (tab === 'catalogue') {
        const c = await apiRequest('/api/admin/catalogue/status', { headers });
        setCatalogue(c);
      } else if (tab === 'activity') {
        const v = await apiRequest('/api/admin/verifications?limit=50', { headers });
        setActivityLogs(v.items || []);
      } else if (tab === 'imports') {
        const imp = await apiRequest('/api/admin/imports', { headers });
        setImportHistoryData(imp.imports || []);
      } else if (tab === 'users') {
        const u = await apiRequest('/api/admin/users', { headers });
        setUsersData(u);
      } else if (tab === 'audit') {
        const params = new URLSearchParams({ limit: '50', action: auditFilter });
        const a = await apiRequest(`/api/admin/audit-logs?${params.toString()}`, { headers });
        setAuditLogs(a.items || []);
      } else if (tab === 'health') {
        const h = await apiRequest('/api/admin/system-health', { headers });
        setHealthData(h);
      } else if (tab === 'settings') {
        const s = await apiRequest('/api/admin/settings', { headers });
        setSettingsData(s);
      }
    } catch (err) {
      if (!handleSessionExpiry(err)) {
        setApiError(err?.message || 'Failed to load administrative data.');
      }
    }
  }, [token, authHeaders, medPage, medSearch, ingFilter, strFilter, auditFilter, handleSessionExpiry]);

  useEffect(() => {
    if (token) fetchTab(activeTab);
  }, [token, activeTab, fetchTab]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loginBusy) return;
    if (!accessKey.trim() || !email.trim() || !password.trim()) {
      setLoginError('Please enter Special Admin Access Key, admin email, and password.');
      return;
    }
    setLoginBusy(true);
    setLoginError('');
    try {
      const data = await apiRequest('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({
          access_key: accessKey.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      sessionStorage.setItem('admin_token', data.access_token);
      sessionStorage.setItem('admin_user', data.username);
      setToken(data.access_token);
      setAdminUser(data.username);
      setAccessKey('');
      setPassword('');
    } catch (err) {
      setLoginError(err?.message || 'Authentication failed.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (token) {
        await apiRequest('/api/admin/logout', { method: 'POST', headers: authHeaders() });
      }
    } catch {
      // Ignore logout network failure, always clear local token
    } finally {
      sessionStorage.removeItem('admin_token');
      sessionStorage.removeItem('admin_user');
      setToken('');
      setAdminUser('');
    }
  };

  const handleToggleStatus = async (med) => {
    const next = med.verification_status === 'VERIFIED' ? 'UNVERIFIED' : 'VERIFIED';
    try {
      await apiRequest(`/api/admin/medicines/${med.id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ verification_status: next }),
      });
      fetchTab('medicines');
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'Status update failed');
    }
  };

  const handleDeleteMed = async (med) => {
    if (!window.confirm(`Permanently delete '${med.brand_name}' (ID ${med.id}) from medicines.db?`)) return;
    try {
      await apiRequest(`/api/admin/medicines/${med.id}?confirm=true`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      setSelectedMed(null);
      fetchTab('medicines');
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'Delete failed');
    }
  };

  const handleCreateMed = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/medicines', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(newMed),
      });
      setShowAddMed(false);
      setNewMed({ brand_name: '', generic_name: '', active_ingredients: '', strength: '', dosage_form: 'Tablet', manufacturer: '' });
      fetchTab('medicines');
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'Create medicine failed');
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    if (!csvFile) return;
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const resp = await fetch(`${API_BASE_URL}/api/admin/catalogue/import-csv`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd,
      });
      if (!resp.ok) {
        const d = await resp.json().catch(() => ({}));
        throw new Error(d.detail || `Import failed (${resp.status})`);
      }
      setCsvFile(null);
      fetchTab('catalogue');
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'CSV import failed');
    }
  };

  const handleRollback = async (importId) => {
    if (!window.confirm(`Roll back import batch #${importId}?`)) return;
    try {
      await apiRequest(`/api/admin/catalogue/rollback/${importId}`, {
        method: 'POST',
        headers: authHeaders(),
      });
      fetchTab('catalogue');
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'Rollback failed');
    }
  };

  const handleCreateAdminUser = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ email: newAdminUser.email.trim().toLowerCase(), password: newAdminUser.password, role: 'admin' }),
      });
      setNewAdminUser({ email: '', password: '' });
      fetchTab('users');
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'Failed to create admin');
    }
  };

  const handleUpdateSetting = async (patch) => {
    try {
      const updated = await apiRequest('/api/admin/settings', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(patch),
      });
      setSettingsData(updated);
    } catch (err) {
      if (!handleSessionExpiry(err)) setApiError(err?.message || 'Settings update failed');
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-lg border border-blue-100 p-8 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">Admin Portal Login</h1>
                <p className="text-xs text-slate-500">Server-Verified Authorization Required</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExitAdmin}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Public Site
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="adm-key" className="block text-sm font-medium text-slate-700 mb-1">
                Special Admin Access Key
              </label>
              <input
                id="adm-key"
                type="password"
                required
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Server access key"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="adm-user" className="block text-sm font-medium text-slate-700 mb-1">
                Admin Email Address
              </label>
              <input
                id="adm-user"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="adm-pass" className="block text-sm font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="adm-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {loginError && (
              <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition cursor-pointer"
            >
              {loginBusy ? 'Verifying Credentials...' : 'Sign In to Admin Workspace'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-100 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm">Medicine-Check</div>
              <div className="text-xs text-blue-300">Admin Console</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Admin navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                  if (typeof window !== 'undefined' && window.history?.pushState) {
                    window.history.pushState({}, '', item.path);
                  }
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1">
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Public Website</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-red-300 hover:bg-red-950/50 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main White Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-xl font-bold text-slate-900">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>
          <span className="text-xs font-medium px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            Authenticated: {adminUser || 'admin'}
          </span>
        </header>

        <main className="flex-1 p-6 space-y-6 overflow-y-auto">
          {apiError && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm">
              {apiError}
            </div>
          )}

          {activeTab === 'dashboard' && dashboard && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Registered Users', value: dashboard.total_registered_users ?? 0, sub: 'Mobile OTP accounts' },
                  { label: 'Total Medicine Records', value: dashboard.total_medicines, sub: `${dashboard.verified_medicines} verified` },
                  { label: 'Package Screenings', value: dashboard.total_package_screenings, sub: `${dashboard.total_prescription_verifications} Rx verifications` },
                  { label: 'Matched / Not Matched', value: `${dashboard.matched_count} / ${dashboard.not_matched_count}`, sub: `${dashboard.unverified_verdicts_count} unverified` },
                  { label: 'Expiry Warnings', value: dashboard.expiry_warnings_count, sub: `System: ${dashboard.system_status}` },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
                    <div className="text-sm text-slate-500 font-medium">{kpi.label}</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{kpi.value}</div>
                    <div className="text-xs text-blue-600 mt-1">{kpi.sub}</div>
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-3">
                <h2 className="text-base font-bold text-slate-900">Recent Verification Activity</h2>
                {dashboard.recent_activity?.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Verdict</th>
                          <th className="px-3 py-2">Expiry</th>
                          <th className="px-3 py-2">Summary</th>
                          <th className="px-3 py-2">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dashboard.recent_activity.map((ev) => (
                          <tr key={ev.id}>
                            <td className="px-3 py-2 font-medium capitalize">{ev.event_type}</td>
                            <td className="px-3 py-2 font-semibold">{ev.verdict}</td>
                            <td className="px-3 py-2">{ev.expiry_status || 'N/A'}</td>
                            <td className="px-3 py-2 text-slate-600">{ev.summary}</td>
                            <td className="px-3 py-2 text-slate-500 text-xs">{ev.created_at}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    Historical screening activity is currently unavailable (0 screenings recorded in this database).
                  </p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'medicines' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-wrap gap-3 items-center justify-between">
                <div className="flex flex-wrap gap-2 flex-1">
                  <div className="relative min-w-[180px] flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={medSearch}
                      onChange={(e) => { setMedPage(0); setMedSearch(e.target.value); }}
                      placeholder="Search brand / generic..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    value={ingFilter}
                    onChange={(e) => { setMedPage(0); setIngFilter(e.target.value); }}
                    placeholder="Filter ingredient..."
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm w-44"
                  />
                  <input
                    type="text"
                    value={strFilter}
                    onChange={(e) => { setMedPage(0); setStrFilter(e.target.value); }}
                    placeholder="Filter strength (650 mg)..."
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMed(!showAddMed)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Medicine</span>
                </button>
              </div>

              {showAddMed && (
                <form onSubmit={handleCreateMed} className="bg-white rounded-2xl p-5 border border-blue-200 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input required placeholder="Brand Name *" value={newMed.brand_name} onChange={(e) => setNewMed({ ...newMed, brand_name: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input placeholder="Generic Name" value={newMed.generic_name} onChange={(e) => setNewMed({ ...newMed, generic_name: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input placeholder="Active Ingredients (e.g. Paracetamol 500 mg)" value={newMed.active_ingredients} onChange={(e) => setNewMed({ ...newMed, active_ingredients: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input placeholder="Strength" value={newMed.strength} onChange={(e) => setNewMed({ ...newMed, strength: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input placeholder="Dosage Form" value={newMed.dosage_form} onChange={(e) => setNewMed({ ...newMed, dosage_form: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <input placeholder="Manufacturer" value={newMed.manufacturer} onChange={(e) => setNewMed({ ...newMed, manufacturer: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  <div className="sm:col-span-3 flex gap-2">
                    <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold cursor-pointer">Save Record</button>
                    <button type="button" onClick={() => setShowAddMed(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm cursor-pointer">Cancel</button>
                  </div>
                </form>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Brand Name</th>
                        <th className="px-4 py-3 font-semibold">Ingredients / Generic</th>
                        <th className="px-4 py-3 font-semibold">Strength</th>
                        <th className="px-4 py-3 font-semibold">Manufacturer</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {medicines.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900">{m.brand_name}</td>
                          <td className="px-4 py-3 text-slate-600">{m.active_ingredients || m.generic_name || 'N/A'}</td>
                          <td className="px-4 py-3 text-slate-600">{m.strength || 'N/A'}</td>
                          <td className="px-4 py-3 text-slate-600">{m.manufacturer || 'N/A'}</td>
                          <td className="px-4 py-3"><StatusBadge status={m.verification_status} /></td>
                          <td className="px-4 py-3 flex gap-3">
                            <button type="button" onClick={() => setSelectedMed(m)} className="text-xs font-semibold text-slate-700 hover:underline cursor-pointer">Inspect</button>
                            <button type="button" onClick={() => handleToggleStatus(m)} className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer">Toggle Status</button>
                            <button type="button" onClick={() => handleDeleteMed(m)} className="text-xs font-semibold text-red-600 hover:underline cursor-pointer">Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <span>Total matching records: {medTotal}</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={medPage === 0} onClick={() => setMedPage((p) => Math.max(0, p - 1))} className="px-3 py-1 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer">Previous</button>
                    <span>Page {medPage + 1}</span>
                    <button type="button" disabled={(medPage + 1) * 25 >= medTotal} onClick={() => setMedPage((p) => p + 1)} className="px-3 py-1 rounded-lg border border-slate-300 disabled:opacity-40 cursor-pointer">Next</button>
                  </div>
                </div>
              </div>

              {selectedMed && (
                <div className="bg-white rounded-2xl p-5 border border-blue-200 shadow-sm space-y-2 text-sm">
                  <div className="flex justify-between items-center">
                    <h3 className="font-bold text-slate-900">Record #{selectedMed.id}: {selectedMed.brand_name}</h3>
                    <button type="button" onClick={() => setSelectedMed(null)} className="text-xs text-slate-500 cursor-pointer">Close</button>
                  </div>
                  <p><strong>Generic:</strong> {selectedMed.generic_name || 'N/A'} | <strong>Active Ingredients:</strong> {selectedMed.active_ingredients || 'N/A'}</p>
                  <p><strong>Strength:</strong> {selectedMed.strength || 'N/A'} | <strong>Form:</strong> {selectedMed.dosage_form || 'N/A'} | <strong>Manufacturer:</strong> {selectedMed.manufacturer || 'N/A'}</p>
                  <p><strong>Source:</strong> {selectedMed.source || 'N/A'}</p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'catalogue' && catalogue && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl p-5 border border-slate-200"><div className="text-xs text-slate-500">Total Records</div><div className="text-2xl font-bold">{catalogue.total_records}</div></div>
                <div className="bg-white rounded-2xl p-5 border border-slate-200"><div className="text-xs text-slate-500">Verified</div><div className="text-2xl font-bold text-emerald-700">{catalogue.verified_records}</div></div>
                <div className="bg-white rounded-2xl p-5 border border-slate-200"><div className="text-xs text-slate-500">Unverified</div><div className="text-2xl font-bold text-slate-700">{catalogue.unverified_records}</div></div>
              </div>

              <form onSubmit={handleImportCsv} className="bg-white rounded-2xl p-6 border border-slate-200 space-y-3">
                <h2 className="font-bold text-slate-900 text-base">Import Catalogue CSV (Auto-Backup &amp; Deduplication)</h2>
                <div className="flex flex-wrap gap-3 items-center">
                  <input type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} className="text-sm" />
                  <button type="submit" disabled={!csvFile} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Import CSV</span>
                  </button>
                </div>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm">Import History</div>
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr><th className="px-4 py-2">File</th><th className="px-4 py-2">Inserted / Skipped</th><th className="px-4 py-2">Actor</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(catalogue.imports || []).map((imp) => (
                      <tr key={imp.id}>
                        <td className="px-4 py-2 font-medium">{imp.filename}</td>
                        <td className="px-4 py-2">{imp.inserted_count} / {imp.skipped_count}</td>
                        <td className="px-4 py-2">{imp.actor}</td>
                        <td className="px-4 py-2">{imp.status}</td>
                        <td className="px-4 py-2">
                          {imp.status === 'ACTIVE' && (
                            <button type="button" onClick={() => handleRollback(imp.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer">
                              <RotateCcw className="w-3 h-3" />
                              <span>Rollback</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'users' && usersData && (
            <div className="space-y-6">
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-900">
                <strong>Registered Mobile Users ({usersData.registered_users_count ?? 0}):</strong> {usersData.public_users_note}
              </div>

              {(usersData.public_users || []).length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm">Registered Patients (Privacy Masked)</div>
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr><th className="px-4 py-2">User ID</th><th className="px-4 py-2">Masked Mobile</th><th className="px-4 py-2">Display Name</th><th className="px-4 py-2">Last Login</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {usersData.public_users.map((pu) => (
                        <tr key={pu.id}>
                          <td className="px-4 py-2 font-mono text-xs">#{pu.id}</td>
                          <td className="px-4 py-2 font-medium">{pu.phone_masked}</td>
                          <td className="px-4 py-2">{pu.display_name || 'Not set'}</td>
                          <td className="px-4 py-2 text-xs text-slate-500">{pu.last_login_at || pu.created_at}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <form onSubmit={handleCreateAdminUser} className="bg-white rounded-2xl p-5 border border-slate-200 flex flex-wrap gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium mb-1">New Admin Email</label>
                  <input required minLength={3} type="email" value={newAdminUser.email} onChange={(e) => setNewAdminUser({ ...newAdminUser, email: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Password (min 8 chars)</label>
                  <input required minLength={8} type="password" value={newAdminUser.password} onChange={(e) => setNewAdminUser({ ...newAdminUser, password: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold cursor-pointer">Create Admin</button>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Created At</th><th className="px-4 py-3">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(usersData.admin_accounts || []).map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-medium">{u.username}</td>
                        <td className="px-4 py-3">{u.role}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{u.created_at}</td>
                        <td className="px-4 py-3">
                          {u.username !== adminUser && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Delete admin '${u.username}'?`)) return;
                                await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE', headers: authHeaders() });
                                fetchTab('users');
                              }}
                              className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'activity' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm">All Verification &amp; Screening Activity (Non-PII)</div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr><th className="px-4 py-2">Report ID</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Verdict</th><th className="px-4 py-2">Expiry</th><th className="px-4 py-2">Summary</th><th className="px-4 py-2">Timestamp</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activityLogs.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-2 font-mono text-xs">{ev.report_id || ev.id}</td>
                      <td className="px-4 py-2 font-medium">{ev.event_type}</td>
                      <td className="px-4 py-2 font-semibold">{ev.verdict}</td>
                      <td className="px-4 py-2 text-xs">{ev.expiry_status || 'N/A'}</td>
                      <td className="px-4 py-2 text-slate-600 text-xs">{ev.summary}</td>
                      <td className="px-4 py-2 text-slate-500 text-xs">{ev.created_at}</td>
                    </tr>
                  ))}
                  {activityLogs.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">No verification events recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'imports' && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm">Unified &amp; CSV Import Reconciliation History</div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr><th className="px-4 py-2">Source / File</th><th className="px-4 py-2">Total</th><th className="px-4 py-2">Created / Skipped / Conflicts</th><th className="px-4 py-2">Actor</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importHistoryData.map((imp) => (
                    <tr key={imp.id}>
                      <td className="px-4 py-2 font-medium">{imp.source_name || imp.filename}</td>
                      <td className="px-4 py-2">{imp.records_total ?? '-'}</td>
                      <td className="px-4 py-2">{imp.inserted_count} / {imp.skipped_count} / {imp.conflict_count ?? 0}</td>
                      <td className="px-4 py-2">{imp.actor}</td>
                      <td className="px-4 py-2">{imp.status}</td>
                      <td className="px-4 py-2">
                        {imp.status === 'ACTIVE' && (
                          <button type="button" onClick={() => handleRollback(imp.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer">
                            <RotateCcw className="w-3 h-3" />
                            <span>Rollback</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 flex gap-3">
                <input
                  type="text"
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  placeholder="Filter by action (e.g. ADMIN_LOGIN, MEDICINE)..."
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Outcome</th>
                      <th className="px-4 py-3">Details</th>
                      <th className="px-4 py-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-3 font-medium">{log.actor}</td>
                        <td className="px-4 py-3 font-mono text-xs text-blue-700">{log.action}</td>
                        <td className="px-4 py-3 text-xs font-semibold">{log.outcome || 'SUCCESS'}</td>
                        <td className="px-4 py-3 text-slate-600 text-xs">{log.details || log.target_id || '-'}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs">{log.created_at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'health' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl p-4 border border-slate-200">
                <div className="text-sm text-slate-600">
                  Last checked: <strong>{healthData?.checked_at || 'Checking...'}</strong> · API latency: <strong>{healthData?.response_time_ms ?? '-'} ms</strong>
                </div>
                <button
                  type="button"
                  onClick={() => fetchTab('health')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Refresh Status</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center"><span className="font-bold">Frontend UI</span><StatusBadge status="Operational" /></div>
                  <div className="text-xs text-slate-500">React 19 + Vite connected to {API_BASE_URL}</div>
                </div>
                {(healthData?.checks || []).map((chk) => (
                  <div key={chk.name} className="bg-white rounded-2xl p-5 border border-slate-200 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-slate-900">{chk.name}</span>
                      <StatusBadge status={chk.status} />
                    </div>
                    <div className="text-xs text-slate-600">{chk.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'settings' && settingsData && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-4 max-w-2xl">
              <h2 className="text-base font-bold text-slate-900">Supported Administrative Settings</h2>
              <div className="space-y-3 text-sm text-slate-700">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200">
                  <span>Require exact active ingredient match for MATCHED verdict</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settingsData.supported?.require_exact_ingredient_match)}
                    onChange={(e) => handleUpdateSetting({ require_exact_ingredient_match: e.target.checked })}
                    className="accent-blue-600 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200">
                  <span>Log all admin catalogue edits to audit_logs</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settingsData.supported?.log_all_admin_edits)}
                    onChange={(e) => handleUpdateSetting({ log_all_admin_edits: e.target.checked })}
                    className="accent-blue-600 w-4 h-4"
                  />
                </label>
                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200">
                  <span>Max Upload File Size (MB)</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={settingsData.supported?.max_upload_mb ?? 10}
                    onChange={(e) => handleUpdateSetting({ max_upload_mb: Number(e.target.value) || 10 })}
                    className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <h3 className="text-xs font-bold uppercase text-slate-500">Security Key Rotation</h3>
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
                  To rotate <code>ADMIN_ACCESS_KEY</code> and revoke active admin sessions, run <code>backend_v2\scripts\rotate_keys.py</code> on the host server. Secrets are never exposed in browser clients.
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <h3 className="text-xs font-bold uppercase text-slate-500">Unsupported / Disabled Settings</h3>
                {(settingsData.unsupported || []).map((u) => (
                  <div key={u.key} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    {u.label}
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
