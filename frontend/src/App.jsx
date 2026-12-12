import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { AccessibilityProvider } from './context/AccessibilityContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import HomePage from './pages/HomePage';
import SafetyPage from './pages/SafetyPage';
import AboutPage from './pages/AboutPage';
import MedicineSearchPage from './pages/MedicineSearchPage';
import DetectMedicinePage from './pages/DetectMedicinePage';
import AdminPortal from './pages/AdminPortal';
import PrescriptionMatchPage from './pages/PrescriptionMatchPage';
import AlternativeMedicinesPage from './pages/AlternativeMedicinesPage';
import UserLoginPage from './pages/UserLoginPage';
import UserProfilePage from './pages/UserProfilePage';
import ErrorBoundary from './components/ErrorBoundary';
import { API_BASE_URL, getStoredUser } from './services/api';
import AssistantModal from './components/AssistantModal';

function BackendStatus() {
  const [status, setStatus] = useState('checking');
  const [checking, setChecking] = useState(false);

  const checkBackend = async () => {
    setChecking(true);
    setStatus('checking');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 120000);
    try {
      const response = await fetch(`${API_BASE_URL}/api/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Health check returned ${response.status}`);
      const health = await response.json();
      if (health.status !== 'ok' || health.database !== 'connected') throw new Error('Backend database is not ready');
      setStatus('online');
    } catch {
      setStatus('offline');
    } finally {
      window.clearTimeout(timeout);
      setChecking(false);
    }
  };

  useEffect(() => { checkBackend(); }, []);

  const statusText = status === 'online' ? 'Backend online' : status === 'offline' ? 'Backend offline' : 'Waking backend…';
  const dotClass = status === 'online' ? 'bg-emerald-500' : status === 'offline' ? 'bg-rose-500' : 'bg-amber-400 animate-pulse';

  return (
    <div className="fixed bottom-5 left-4 z-40 flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100">
      <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} aria-hidden="true" />
      <span aria-live="polite">{statusText}</span>
      <button type="button" onClick={checkBackend} disabled={checking} className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 hover:bg-slate-200 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
        {checking ? 'Checking…' : 'Check / Wake'}
      </button>
      <a href={`${API_BASE_URL}/api/health`} target="_blank" rel="noreferrer" className="text-blue-600 underline dark:text-blue-400">Status</a>
    </div>
  );
}

const ALLOWED_ADMIN_PATHS = new Set([
  '/admin',
  '/admin/dashboard',
  '/admin/medicines',
  '/admin/catalogue',
  '/admin/users',
  '/admin/activity',
  '/admin/imports',
  '/admin/audit',
  '/admin/health',
  '/admin/settings',
]);

export default function App() {
  const [activePage, setActivePage] = useState('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentUser, setCurrentUser] = useState(() => getStoredUser());
  const [assistantOpen, setAssistantOpen] = useState(false);

  const pathname =
    typeof window !== 'undefined'
      ? window.location.pathname.replace(/\/+$/, '') || '/'
      : '/';

  if (ALLOWED_ADMIN_PATHS.has(pathname)) {
    return (
      <AccessibilityProvider>
        <ErrorBoundary>
          <AdminPortal
            initialPath={pathname}
            onExitAdmin={() => {
              window.location.assign('/');
            }}
          />
        </ErrorBoundary>
      </AccessibilityProvider>
    );
  }

  // Reject invalid admin paths such as /admin4 or /admin/unknown
  if (pathname.startsWith('/admin')) {
    return (
      <AccessibilityProvider>
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
            <h1 className="text-2xl font-bold text-slate-900">404 — Invalid Admin Route</h1>
            <p className="text-sm text-slate-600">
              The route <code className="px-1.5 py-0.5 rounded bg-slate-100">{pathname}</code> is not a valid administrative endpoint.
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Return to Public Website
            </button>
          </div>
        </div>
      </AccessibilityProvider>
    );
  }

  const handleQuickSearch = (query) => {
    setSearchQuery(query);
    setActivePage('search');
  };

  return (
    <AccessibilityProvider>
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
        <Navbar activePage={activePage} onNavigate={setActivePage} currentUser={currentUser} />

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <ErrorBoundary>
            {activePage === 'home' && (
              <HomePage onNavigate={setActivePage} onQuickSearch={handleQuickSearch} />
            )}
            {activePage === 'safety' && <SafetyPage />}
            {activePage === 'about' && <AboutPage />}
            {activePage === 'detect' && <DetectMedicinePage />}
            {activePage === 'prescription' && <PrescriptionMatchPage />}
            {activePage === 'alternatives' && <AlternativeMedicinesPage />}
            {activePage === 'search' && (
              <MedicineSearchPage initialQuery={searchQuery} />
            )}
            {activePage === 'userLogin' && (
              <UserLoginPage
                onLoginSuccess={(data) => {
                  setCurrentUser(data.user || getStoredUser());
                  setActivePage('home');
                }}
                onCancel={() => setActivePage('home')}
              />
            )}
            {activePage === 'userProfile' && (
              <UserProfilePage
                onNavigate={setActivePage}
                onLogoutComplete={() => {
                  setCurrentUser(null);
                  setActivePage('home');
                }}
                onSessionExpired={() => {
                  setCurrentUser(null);
                  setActivePage('userLogin');
                }}
              />
            )}
          </ErrorBoundary>
        </main>

        <Footer onNavigate={setActivePage} />
        <BackendStatus />

        <button
          type="button"
          onClick={() => setAssistantOpen(true)}
          aria-label="Open MediBot medicine assistant"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-blue-600 px-5 py-3.5 text-white font-semibold shadow-xl shadow-blue-900/20 hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-300 transition"
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          <span>Ask MediBot</span>
        </button>
        <AssistantModal isOpen={assistantOpen} onClose={() => setAssistantOpen(false)} />
      </div>
    </AccessibilityProvider>
  );
}
