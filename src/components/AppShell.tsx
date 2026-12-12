import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Radio,
  ScrollText,
  Settings,
  Shield,
  Sliders,
  Sprout,
  Sun,
  User as UserIcon,
  Users,
  Wheat,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Alert, LanguageCode } from '../shared/types';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

export type AppPage =
  | 'dashboard'
  | 'farms'
  | 'devices'
  | 'monitoring'
  | 'alerts'
  | 'solar'
  | 'analytics'
  | 'reports'
  | 'crop-history'
  | 'settings'
  | 'profile'
  | 'guide'
  | 'admin-dashboard'
  | 'admin-users'
  | 'admin-farms'
  | 'admin-devices'
  | 'admin-alerts'
  | 'admin-simulation'
  | 'admin-logs'
  | 'admin-settings';

interface AppShellProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  breadcrumbDetail?: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activePage,
  onNavigate,
  breadcrumbDetail,
  children,
}) => {
  const {
    user,
    theme,
    language,
    unreadAlerts,
    setUnreadAlerts,
    apiFetch,
    t,
    toggleThemeQuick,
    setLanguageQuick,
    logout,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentAlerts, setRecentAlerts] = useState<Alert[]>([]);

  const toggleNotifCenter = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    setProfileMenuOpen(false);
    if (next) {
      try {
        const res = await apiFetch<{ alerts: Alert[] }>('/api/alerts');
        setRecentAlerts(res.alerts.slice(0, 5));
        setUnreadAlerts(res.alerts.filter((a) => !a.isRead).length);
      } catch {
        // Ignore transient poll error
      }
    }
  };

  const farmerNav: { id: AppPage; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: t('navDashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'farms', label: t('navFarms'), icon: <MapPin className="w-4 h-4" /> },
    { id: 'devices', label: t('navDevices'), icon: <Cpu className="w-4 h-4" /> },
    { id: 'monitoring', label: t('navMonitoring'), icon: <Radio className="w-4 h-4" /> },
    {
      id: 'alerts',
      label: t('navAlerts'),
      icon: <Bell className="w-4 h-4" />,
      badge: unreadAlerts > 0 ? unreadAlerts : undefined,
    },
    { id: 'solar', label: t('navSolar'), icon: <Sun className="w-4 h-4" /> },
    { id: 'analytics', label: t('navAnalytics'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'reports', label: t('navReports'), icon: <FileText className="w-4 h-4" /> },
    { id: 'crop-history', label: t('navCropHistory'), icon: <Wheat className="w-4 h-4" /> },
    { id: 'settings', label: t('navSettings'), icon: <Settings className="w-4 h-4" /> },
    { id: 'guide', label: t('navGuide'), icon: <BookOpen className="w-4 h-4" /> },
  ];

  const adminNav: { id: AppPage; label: string; icon: React.ReactNode }[] = [
    { id: 'admin-dashboard', label: t('navAdminDashboard'), icon: <Shield className="w-4 h-4" /> },
    { id: 'admin-users', label: t('navAdminUsers'), icon: <Users className="w-4 h-4" /> },
    { id: 'admin-farms', label: t('navAdminFarms'), icon: <MapPin className="w-4 h-4" /> },
    { id: 'admin-devices', label: t('navAdminDevices'), icon: <Cpu className="w-4 h-4" /> },
    { id: 'admin-alerts', label: t('navAdminAlerts'), icon: <Bell className="w-4 h-4" /> },
    { id: 'admin-simulation', label: t('navAdminSimulation'), icon: <Activity className="w-4 h-4" /> },
    { id: 'admin-logs', label: t('navAdminLogs'), icon: <ScrollText className="w-4 h-4" /> },
    { id: 'admin-settings', label: t('navAdminSettings'), icon: <Sliders className="w-4 h-4" /> },
  ];

  const currentLabel =
    [...farmerNav, ...adminNav].find((n) => n.id === activePage)?.label ??
    (activePage === 'profile' ? t('profile') : 'SolarGuard');

  const handleSelectPage = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
    setProfileMenuOpen(false);
    setNotifOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAF7] dark:bg-[#0D1411] text-[#26332C] dark:text-[#EDF2EE]">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] transition-all duration-200 ${
          collapsed ? 'lg:w-[70px]' : 'lg:w-[252px]'
        } ${mobileOpen ? 'translate-x-0 w-[260px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectPage(user?.role === 'admin' ? 'admin-dashboard' : 'dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-[#176B45] flex items-center justify-center text-[#E7B84B] shrink-0">
              <Sprout className="w-4 h-4" />
            </div>
            {!collapsed && (
              <span className="font-display font-extrabold text-base text-[#176B45] dark:text-[#6EE7B7] truncate">
                {t('brand')}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-md text-[#758279] hover:text-[#176B45] hover:bg-neutral-100 dark:hover:bg-neutral-800"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-[#758279]"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {!collapsed && (
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[#758279] dark:text-[#9AA89F]">
              Farmer Workspace
            </p>
          )}
          {farmerNav.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPage(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#176B45] text-white'
                    : 'text-[#26332C] dark:text-[#EDF2EE] hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.badge !== undefined && (
                  <span
                    className={`font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                      active
                        ? 'bg-[#E7B84B] text-[#26332C]'
                        : 'bg-[#E7B84B]/25 text-[#92610A] dark:text-[#E7B84B]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {user?.role === 'admin' && (
            <div className="pt-4 mt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-1">
              {!collapsed && (
                <p className="px-2.5 pb-1 text-[11px] font-medium text-[#758279] dark:text-[#9AA89F]">
                  Administration
                </p>
              )}
              {adminNav.map((item) => {
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPage(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#176B45] text-white'
                        : 'text-[#26332C] dark:text-[#EDF2EE] hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{t('signOut')}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Simulation Mode Clear Notice */}
        <div className="no-print bg-[#176B45]/10 dark:bg-[#176B45]/25 border-b border-[#176B45]/20 px-4 sm:px-6 py-1.5 flex items-center justify-between gap-4 text-xs text-[#176B45] dark:text-[#6EE7B7]">
          <span className="font-semibold truncate">{t('simulationBanner')}</span>
          <span className="hidden sm:inline font-mono-num shrink-0">
            Role: {user?.role === 'admin' ? 'Administrator' : 'Farmer'}
          </span>
        </div>

        {/* Top Navigation Bar */}
        <header className="no-print sticky top-0 z-30 h-16 border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-[#141E19]/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[#26332C] dark:text-[#EDF2EE]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#758279] dark:text-[#9AA89F] hidden sm:inline">SolarGuard</span>
              <span className="text-[#758279] hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#26332C] dark:text-white truncate">
                {currentLabel}
              </span>
              {breadcrumbDetail && (
                <>
                  <span className="text-[#758279]" aria-hidden="true">/</span>
                  <span className="text-[#176B45] dark:text-[#6EE7B7] font-medium truncate">
                    {breadcrumbDetail}
                  </span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />

            <select
              aria-label={t('languageLabel')}
              value={language}
              onChange={(e) => setLanguageQuick(e.target.value as LanguageCode)}
              className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#176B45]"
            >
              <option value="en">EN</option>
              <option value="mr">मराठी</option>
              <option value="hi">हिंदी</option>
            </select>

            <button
              type="button"
              onClick={toggleThemeQuick}
              aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
              className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#E7B84B]" />
              ) : (
                <Moon className="w-4 h-4 text-[#26332C]" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={toggleNotifCenter}
                aria-expanded={notifOpen}
                aria-label={`Alerts (${unreadAlerts} unread)`}
                className="relative p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
              >
                <Bell className="w-4 h-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                    {unreadAlerts}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] shadow-lg z-50 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
                    <span className="text-xs font-bold">Notification Center</span>
                    <button
                      type="button"
                      onClick={() => handleSelectPage('alerts')}
                      className="text-[11px] font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
                    >
                      Open All Alerts
                    </button>
                  </div>
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800 max-h-72 overflow-y-auto">
                    {recentAlerts.length === 0 ? (
                      <p className="p-4 text-xs text-[#758279] text-center">No recent alerts.</p>
                    ) : (
                      recentAlerts.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => handleSelectPage('alerts')}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                              {a.alertType}
                            </span>
                            <span className="font-mono-num text-[#758279]">
                              {new Date(a.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5 line-clamp-2">
                            {a.description}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                aria-expanded={profileMenuOpen}
                className="flex items-center gap-2 rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
              >
                <span className="w-6 h-6 rounded-full bg-[#176B45] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                  {user?.fullName.slice(0, 1).toUpperCase() ?? 'U'}
                </span>
                <span className="hidden md:inline max-w-[120px] truncate">{user?.fullName}</span>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] shadow-lg py-1.5 z-50">
                  <div className="px-3.5 py-2 border-b border-neutral-100 dark:border-neutral-800">
                    <p className="text-xs font-semibold truncate">{user?.fullName}</p>
                    <p className="text-[11px] text-[#758279] dark:text-[#9AA89F] truncate">
                      {user?.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectPage('profile')}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    {t('profile')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPage('settings')}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    {t('navSettings')}
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t('signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
      <OfflineIndicator />
    </div>
  );
};
