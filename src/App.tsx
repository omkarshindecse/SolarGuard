import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LandingPage } from './components/LandingPage';
import { AuthPages, type AuthMode } from './components/AuthPages';
import { AppShell, type AppPage } from './components/AppShell';
import { FarmerDashboard } from './components/FarmerDashboard';
import { FarmsPage } from './components/FarmsPage';
import { DevicesPage } from './components/DevicesPage';
import { LiveMonitoringPage } from './components/LiveMonitoringPage';
import { AlertsPage } from './components/AlertsPage';
import { SolarMonitoringPage } from './components/SolarMonitoringPage';
import { AnalyticsReportsPage } from './components/AnalyticsReportsPage';
import { CropHistoryPage } from './components/CropHistoryPage';
import { SettingsProfilePage } from './components/SettingsProfilePage';
import {
  AdminActivityLogsPage,
  AdminDashboard,
  AdminSettingsPage,
  AdminUsersPage,
} from './components/AdminPages';

const SolarGuardRouter: React.FC = () => {
  const { user, authLoading } = useApp();
  const [publicScreen, setPublicScreen] = useState<'landing' | AuthMode>('landing');
  const [activePage, setActivePage] = useState<AppPage>('dashboard');

  useEffect(() => {
    if (!user) {
      setActivePage('dashboard');
    } else if (user.role === 'admin' && activePage === 'dashboard') {
      setActivePage('admin-dashboard');
    } else if (user.role === 'farmer' && activePage.startsWith('admin-')) {
      setActivePage('dashboard');
    }
  }, [user, activePage]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAF7] dark:bg-[#0D1411]">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-[#176B45] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs text-[#758279]">Loading SolarGuard...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (publicScreen === 'landing') {
      return <LandingPage onNavigateAuth={(mode) => setPublicScreen(mode)} />;
    }
    return (
      <AuthPages
        mode={publicScreen}
        onChangeMode={(mode) => setPublicScreen(mode)}
        onBackLanding={() => setPublicScreen('landing')}
      />
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <FarmerDashboard onNavigate={setActivePage} />;
      case 'farms':
        return <FarmsPage adminAll={user.role === 'admin'} />;
      case 'devices':
        return <DevicesPage adminAll={user.role === 'admin'} />;
      case 'monitoring':
        return <LiveMonitoringPage adminAll={user.role === 'admin'} />;
      case 'alerts':
        return <AlertsPage adminAll={user.role === 'admin'} />;
      case 'solar':
        return <SolarMonitoringPage adminAll={user.role === 'admin'} />;
      case 'analytics':
        return <AnalyticsReportsPage mode="analytics" adminAll={user.role === 'admin'} />;
      case 'reports':
        return <AnalyticsReportsPage mode="reports" adminAll={user.role === 'admin'} />;
      case 'crop-history':
        return <CropHistoryPage adminAll={user.role === 'admin'} />;
      case 'settings':
        return <SettingsProfilePage key="settings" initialTab="settings" />;
      case 'profile':
        return <SettingsProfilePage key="profile" initialTab="profile" />;
      case 'guide':
        return <SettingsProfilePage key="guide" initialTab="guide" />;
      case 'admin-dashboard':
        return user.role === 'admin' ? (
          <AdminDashboard onNavigate={setActivePage} />
        ) : (
          <FarmerDashboard onNavigate={setActivePage} />
        );
      case 'admin-users':
        return user.role === 'admin' ? <AdminUsersPage /> : <FarmerDashboard onNavigate={setActivePage} />;
      case 'admin-farms':
        return user.role === 'admin' ? <FarmsPage adminAll /> : <FarmsPage />;
      case 'admin-devices':
        return user.role === 'admin' ? <DevicesPage adminAll /> : <DevicesPage />;
      case 'admin-alerts':
        return user.role === 'admin' ? <AlertsPage adminAll /> : <AlertsPage />;
      case 'admin-simulation':
        return user.role === 'admin' ? <LiveMonitoringPage adminAll /> : <LiveMonitoringPage />;
      case 'admin-logs':
        return user.role === 'admin' ? (
          <AdminActivityLogsPage />
        ) : (
          <FarmerDashboard onNavigate={setActivePage} />
        );
      case 'admin-settings':
        return user.role === 'admin' ? (
          <AdminSettingsPage />
        ) : (
          <SettingsProfilePage initialTab="settings" />
        );
    }
  };

  return (
    <AppShell activePage={activePage} onNavigate={setActivePage}>
      {renderPage()}
    </AppShell>
  );
};

export default function App() {
  return (
    <AppProvider>
      <SolarGuardRouter />
    </AppProvider>
  );
}
