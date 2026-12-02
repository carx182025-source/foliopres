/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { AboutPage, ContactPage, PrivacyPage, TermsPage } from './pages/InfoPages';
import { LoginPage } from './pages/LoginPage';
import { PdfCompressorPage } from './pages/PdfCompressorPage';
import { PdfEditorPage } from './pages/PdfEditorPage';
import { PhotoCompressorPage } from './pages/PhotoCompressorPage';
import { PhotoEditorPage } from './pages/PhotoEditorPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import type { AppRoute } from './types';

const VALID_ROUTES: AppRoute[] = [
  'home',
  'photo-compressor',
  'photo-editor',
  'pdf-compressor',
  'pdf-editor',
  'login',
  'dashboard',
  'history',
  'profile',
  'settings',
  'about',
  'contact',
  'privacy',
  'terms',
];

function getInitialRoute(): AppRoute {
  const hash = window.location.hash.replace(/^#\/?/, '') as AppRoute;
  if (VALID_ROUTES.includes(hash)) return hash;
  const path = window.location.pathname.replace(/^\//, '') as AppRoute;
  if (VALID_ROUTES.includes(path)) return path;
  return 'home';
}

function AppShell() {
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);

  useEffect(() => {
    const onHashChange = () => {
      const next = window.location.hash.replace(/^#\/?/, '') as AppRoute;
      if (VALID_ROUTES.includes(next)) {
        setRoute(next);
      } else if (!window.location.hash) {
        setRoute('home');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    window.location.hash = next === 'home' ? '' : `#/${next}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPage = () => {
    switch (route) {
      case 'photo-compressor':
        return <PhotoCompressorPage navigate={navigate} />;
      case 'photo-editor':
        return <PhotoEditorPage navigate={navigate} />;
      case 'pdf-compressor':
        return <PdfCompressorPage navigate={navigate} />;
      case 'pdf-editor':
        return <PdfEditorPage navigate={navigate} />;
      case 'login':
        return <LoginPage navigate={navigate} />;
      case 'dashboard':
        return <DashboardPage navigate={navigate} />;
      case 'history':
        return <HistoryPage navigate={navigate} />;
      case 'profile':
        return <ProfilePage navigate={navigate} />;
      case 'settings':
        return <SettingsPage navigate={navigate} />;
      case 'about':
        return <AboutPage navigate={navigate} />;
      case 'contact':
        return <ContactPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'terms':
        return <TermsPage />;
      case 'home':
      default:
        return <HomePage navigate={navigate} />;
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Navbar currentRoute={route} navigate={navigate} />
      <main className="flex-1 w-full min-w-0">{renderPage()}</main>
      <Footer navigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
