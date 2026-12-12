import { useState } from 'react';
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
import { getStoredUser } from './services/api';
import AssistantModal from './components/AssistantModal';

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
