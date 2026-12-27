'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  LogOut,
  Menu,
  X,
  ExternalLink,
  Search,
  Bell,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import {
  ADMIN_NAV_GROUPS,
  ALL_ADMIN_NAV_ITEMS,
  AdminRole,
  getAdminRouteMeta,
  isNavItemActive,
} from '@/lib/adminNav';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';

interface AdminNotification {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  title: string;
  description: string;
  href: string;
}

interface GlobalSearchResult {
  medicines: { id: string; medicineName: string; genericName: string; sku: string; packSize: string }[];
  batches: { id: string; productId: string; batchNo: string; sku: string; quantity: number }[];
  categories: { id: string; name: string; slug: string }[];
}

export function AdminShell({
  title,
  hasUnsavedChanges = false,
  isRootLayout = false,
  children,
}: {
  title?: string;
  hasUnsavedChanges?: boolean;
  isRootLayout?: boolean;
  children: React.ReactNode;
}) {
  const ctx = useAdminContext();
  const pathname = usePathname();
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const collapsed = ctx ? ctx.sidebarCollapsed : localCollapsed;
  const setCollapsed = ctx ? ctx.setSidebarCollapsed : setLocalCollapsed;
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [cpCurrent, setCpCurrent] = useState('');
  const [cpNew, setCpNew] = useState('');
  const [cpConfirm, setCpConfirm] = useState('');
  const [cpError, setCpError] = useState('');
  const [cpSaving, setCpSaving] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResult | null>(null);
  const [searching, setSearching] = useState(false);

  const user = ctx?.user ?? null;
  const authLoading = ctx?.authLoading ?? true;
  const brand = ctx?.brand ?? { storeName: 'Medical Store', logoUrl: null };
  const lang = ctx?.lang ?? 'en';
  const effectiveUnsaved = hasUnsavedChanges || Boolean(ctx?.hasUnsavedChanges);

  const routeMeta = useMemo(() => getAdminRouteMeta(pathname), [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    queueMicrotask(() => {
      const savedSidebar = window.localStorage.getItem('sp_admin_sidebar');
      if (savedSidebar === 'collapsed') setCollapsed(true);
      const savedRead = window.localStorage.getItem('sp_admin_notif_read');
      if (savedRead) {
        try {
          setReadNotifIds(JSON.parse(savedRead));
        } catch {
          // ignore
        }
      }
    });
  }, [setCollapsed]);

  // Automatically expand the parent group of the active route
  useEffect(() => {
    queueMicrotask(() => {
      if (routeMeta.activeGroupKey) {
        setCollapsedGroups((prev) =>
          prev[routeMeta.activeGroupKey!] ? { ...prev, [routeMeta.activeGroupKey!]: false } : prev
        );
      }
      setMobileOpen(false);
      setNotifOpen(false);
      setProfileOpen(false);
    });
  }, [pathname, routeMeta.activeGroupKey]);

  // Redirect to login if unauthenticated
  useEffect(() => {
    if (!authLoading && !user && isRootLayout) {
      router.replace('/admin/login');
    }
  }, [authLoading, user, isRootLayout, router]);

  const notificationsQuery = useQuery({
    queryKey: adminKeys.notifications(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{
        items: AdminNotification[];
        counts?: { expiredCount: number; expiringCount: number; expiryAlertsCount: number };
      }>('/admin/notifications', { signal });
      return res.ok && res.data
        ? res.data
        : { items: [], counts: { expiredCount: 0, expiringCount: 0, expiryAlertsCount: 0 } };
    },
    enabled: Boolean(user) && isRootLayout,
    staleTime: STALE_TIMES.notifications,
  });

  // Keyboard shortcut Ctrl/Cmd + K for global search & Escape to close menus
  useEffect(() => {
    if (!isRootLayout) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isRootLayout]);

  // Debounced global search with request cancellation
  useEffect(() => {
    if (!isRootLayout || !searchOpen || !searchQuery.trim()) {
      queueMicrotask(() => {
        setSearchResults(null);
        setSearching(false);
      });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      apiFetch<GlobalSearchResult>(`/admin/search?q=${encodeURIComponent(searchQuery.trim())}`, {
        signal: controller.signal,
      })
        .then((res) => {
          if (res.ok && res.data) setSearchResults(res.data);
        })
        .catch(() => {
          // aborted
        })
        .finally(() => setSearching(false));
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchOpen, isRootLayout]);

  useEffect(() => {
    if (!isRootLayout || !effectiveUnsaved) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [effectiveUnsaved, isRootLayout]);

  // If rendered inside a page while AdminRootLayout already mounted AdminShell, pass through
  if (ctx?.shellMounted && !isRootLayout) {
    return <>{children}</>;
  }

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem('sp_admin_sidebar', next ? 'collapsed' : 'expanded');
  };

  const toggleLang = async () => {
    const next: 'en' | 'hi' = lang === 'en' ? 'hi' : 'en';
    ctx?.setLang(next);
    await apiFetch('/auth/language', { method: 'PATCH', body: JSON.stringify({ language: next }) });
  };

  const notifications = notificationsQuery.data?.items ?? [];
  const expiryAlertsCount = notificationsQuery.data?.counts?.expiryAlertsCount ?? 0;

  const markRead = (id: string) => {
    const next = Array.from(new Set([...readNotifIds, id]));
    setReadNotifIds(next);
    window.localStorage.setItem('sp_admin_notif_read', JSON.stringify(next));
  };

  const markAllRead = () => {
    const next = notifications.map((n) => n.id);
    setReadNotifIds(next);
    window.localStorage.setItem('sp_admin_notif_read', JSON.stringify(next));
  };

  const handleLogout = async () => {
    if (ctx) {
      await ctx.logout();
    } else {
      await apiFetch('/auth/logout', { method: 'POST' });
    }
    router.replace('/admin/login');
  };

  const confirmNavigation = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (effectiveUnsaved && !window.confirm('You have unsaved changes. Leave this page anyway?')) {
      e.preventDefault();
    } else {
      ctx?.setHasUnsavedChanges(false);
      setMobileOpen(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7F8] text-sm text-[#536563]">
        {lang === 'hi' ? 'सत्र सत्यापित हो रहा है...' : 'Verifying session...'}
      </div>
    );
  }

  if (!user) return null;

  if (user.mustChangePassword) {
    const handleRequiredPasswordChange = async (e: React.FormEvent) => {
      e.preventDefault();
      setCpError('');
      if (cpNew.length < 8) {
        setCpError('New password must be at least 8 characters.');
        return;
      }
      if (cpNew !== cpConfirm) {
        setCpError('New passwords do not match.');
        return;
      }
      setCpSaving(true);
      try {
        await apiFetch('/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword: cpCurrent, newPassword: cpNew }),
        });
        window.location.reload();
      } catch (err) {
        setCpError(err instanceof Error ? err.message : 'Unable to update password.');
      } finally {
        setCpSaving(false);
      }
    };

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7F8] p-4">
        <div className="w-full max-w-md bg-white border border-[#E3E9E7] rounded-[16px] p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-[#172B29]">Password Change Required</h1>
            <p className="text-sm text-[#536563]">
              For security, please set a new password before accessing store management.
            </p>
          </div>
          {cpError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {cpError}
            </div>
          )}
          <form onSubmit={handleRequiredPasswordChange} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#172B29] mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={cpCurrent}
                onChange={(e) => setCpCurrent(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[#E3E9E7] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172B29] mb-1">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={cpNew}
                onChange={(e) => setCpNew(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[#E3E9E7] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172B29] mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={cpConfirm}
                onChange={(e) => setCpConfirm(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[#E3E9E7] text-sm"
              />
            </div>
            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleLogout}
                className="h-10 px-4 rounded-lg border border-[#E3E9E7] text-sm font-medium text-[#536563]"
              >
                Sign Out
              </button>
              <button
                type="submit"
                disabled={cpSaving}
                className="h-10 px-5 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-60"
              >
                {cpSaving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const userRole: AdminRole = (user.role as AdminRole) || 'owner';
  const unreadCount = notifications.filter((n) => !readNotifIds.includes(n.id)).length;
  const pageTitle = lang === 'hi' ? routeMeta.titleHi : title || routeMeta.titleEn;

  const initials = user.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const matchingPages = searchQuery.trim()
    ? ALL_ADMIN_NAV_ITEMS.filter((item) => {
        if (item.roles && !item.roles.includes(userRole)) return false;
        const q = searchQuery.trim().toLowerCase();
        return (
          item.labelEn.toLowerCase().includes(q) ||
          item.labelHi.toLowerCase().includes(q) ||
          item.href.toLowerCase().includes(q)
        );
      }).slice(0, 4)
    : [];

  const renderSidebarNav = (isCollapsed: boolean) => (
    <nav className="flex-1 min-h-0 px-2.5 py-3 space-y-4 overflow-y-auto" aria-label="Admin navigation">
      {ADMIN_NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter(
          (item) => !item.roles || item.roles.includes(userRole)
        );
        if (visibleItems.length === 0) return null;
        const isGroupCollapsed = Boolean(collapsedGroups[group.key]);

        return (
          <div key={group.key}>
            {!isCollapsed && (
              <button
                type="button"
                onClick={() =>
                  setCollapsedGroups((p) => ({ ...p, [group.key]: !p[group.key] }))
                }
                className="w-full flex items-center justify-between px-2.5 mb-1.5 text-[11px] font-bold tracking-wider text-emerald-200/70 hover:text-white"
              >
                <span>{lang === 'hi' ? group.titleHi : group.titleEn}</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${isGroupCollapsed ? '-rotate-90' : ''}`}
                />
              </button>
            )}
            {(!isGroupCollapsed || isCollapsed) && (
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item, pathname);
                  const label = lang === 'hi' ? item.labelHi : item.labelEn;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      title={isCollapsed ? label : undefined}
                      aria-current={active ? 'page' : undefined}
                      onClick={confirmNavigation}
                      className={`flex items-center gap-2.5 rounded-xl text-[14px] font-medium transition-colors ${
                        isCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
                      } ${
                        active
                          ? 'bg-[#D7F5E9] text-[#103C36] font-semibold shadow-sm'
                          : 'text-emerald-50/90 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      {!isCollapsed && <span className="truncate flex-1">{label}</span>}
                      {!isCollapsed && item.id === 'expiry-alerts' && expiryAlertsCount > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none shrink-0"
                          title={`${expiryAlertsCount} expiry alerts`}
                        >
                          {expiryAlertsCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen w-full max-w-full min-w-0 flex bg-[#F5F7F8] text-[#172B29]">
      {/* Collapsible Fixed Full-Height Desktop Sidebar (#083B37) */}
      <aside
        className={`hidden lg:flex lg:flex-col fixed top-0 bottom-0 left-0 z-40 h-[100dvh] bg-[#083B37] text-white shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[240px]'
        }`}
      >
        <div className="h-[64px] px-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          {!collapsed && (
            <Link href="/admin" className="flex items-center gap-2.5 min-w-0">
              {brand.logoUrl ? (
                <Image
                  src={brand.logoUrl}
                  alt={brand.storeName}
                  width={32}
                  height={32}
                  unoptimized
                  className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-[#007D69] flex items-center justify-center font-bold text-sm shrink-0">
                  +
                </div>
              )}
              <div className="min-w-0">
                <p className="font-bold text-sm line-clamp-2 leading-tight">{brand.storeName}</p>
                <p className="text-[11px] text-[#D7F5E9]/80 truncate">
                  {lang === 'hi' ? 'प्रबंधन पैनल' : 'Management Panel'}
                </p>
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-2 rounded-lg text-emerald-100 hover:bg-white/10 shrink-0 mx-auto"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderSidebarNav(collapsed)}

        {/* Sidebar Bottom User Footer */}
        <div className="p-2.5 border-t border-white/10 space-y-1 shrink-0">
          {!collapsed && (
            <div className="px-2.5 py-2 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#D7F5E9] text-[#103C36] font-bold text-xs flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{user.displayName}</p>
                <p className="text-[11px] text-emerald-200/75 uppercase tracking-wide">{userRole}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-200 hover:bg-white/10 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{lang === 'hi' ? 'लॉग आउट' : 'Sign Out'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/50"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-[260px] bg-[#083B37] text-white h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[64px] px-4 border-b border-white/10 flex items-center justify-between">
              <span className="font-bold text-sm truncate">{brand.storeName}</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="p-1.5 rounded-lg text-emerald-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarNav(false)}
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-200 hover:bg-white/10"
              >
                <LogOut className="w-4 h-4" />
                <span>{lang === 'hi' ? 'लॉग आउट' : 'Sign Out'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area (offset by fixed sidebar width) */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-[100dvh] transition-[padding] duration-200 ${
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-[240px]'
        }`}
      >
        {/* Sticky White Topbar */}
        <header className="sticky top-0 z-30 w-full min-w-0 h-[64px] bg-white border-b border-[#E2E8E5] px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-[#E2E8E5] text-[#172B29]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2">
              {routeMeta.parentBreadcrumb && (
                <div className="hidden sm:flex items-center gap-1.5 text-sm text-[#657572]">
                  <Link
                    href={routeMeta.parentBreadcrumb.href}
                    className="hover:text-[#007D69] font-medium"
                  >
                    {lang === 'hi'
                      ? routeMeta.parentBreadcrumb.labelHi
                      : routeMeta.parentBreadcrumb.labelEn}
                  </Link>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              )}
              <h1 className="text-[18px] md:text-[20px] font-bold text-[#172B29] truncate leading-tight">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global Search (Ctrl/Cmd+K) */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 h-[38px] px-3 rounded-xl border border-[#E3E9E7] bg-[#F5F7F8] hover:bg-white text-xs text-[#536563] transition-colors"
            >
              <Search className="w-4 h-4 text-[#007D69]" />
              <span className="hidden md:inline">
                {lang === 'hi' ? 'दवा, SKU या बैच खोजें...' : 'Search medicines, SKU, batch...'}
              </span>
              <kbd className="hidden xl:inline px-1.5 py-0.5 text-[10px] rounded bg-white border border-[#E3E9E7]">
                ⌘K
              </kbd>
            </button>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative w-[38px] h-[38px] rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F5F7F8] inline-flex items-center justify-center"
              >
                <Bell className="w-4 h-4 text-[#172B29]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C43D42] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E3E9E7] rounded-2xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#E3E9E7] flex items-center justify-between">
                    <span className="font-bold text-xs uppercase tracking-wider text-[#172B29]">
                      Notifications ({notifications.length})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs font-semibold text-[#007D69] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E3E9E7]">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-[#536563] text-center">All caught up.</p>
                    ) : (
                      notifications.map((n) => {
                        const unread = !readNotifIds.includes(n.id);
                        return (
                          <Link
                            key={n.id}
                            href={n.href}
                            onClick={() => {
                              markRead(n.id);
                              setNotifOpen(false);
                            }}
                            className={`block p-3.5 hover:bg-[#F5F7F8] ${unread ? 'bg-[#D7F5E9]/25' : ''}`}
                          >
                            <p className="text-xs font-bold text-[#172B29]">{n.title}</p>
                            <p className="text-[11px] text-[#536563] mt-0.5">{n.description}</p>
                          </Link>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Hindi / English Toggle */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Toggle admin language"
              className="inline-flex items-center gap-1.5 h-[38px] px-2.5 rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
            >
              <Globe className="w-3.5 h-3.5 text-[#007D69]" />
              <span className="hidden sm:inline">{lang === 'en' ? 'हिन्दी' : 'English'}</span>
            </button>

            {/* View Website */}
            <Link
              href="/"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1.5 h-[38px] px-3 rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#007D69]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'वेबसाइट देखें' : 'View Website'}</span>
            </Link>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-2 h-[38px] pl-1.5 pr-2.5 rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F5F7F8]"
              >
                <span className="w-7 h-7 rounded-lg bg-[#083B37] text-white text-xs font-bold flex items-center justify-center">
                  {initials}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#536563]" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white border border-[#E3E9E7] rounded-2xl shadow-lg py-1.5 z-40 text-xs">
                  <div className="px-3.5 py-2 border-b border-[#E3E9E7]">
                    <p className="font-bold text-[#172B29] truncate">{user.displayName}</p>
                    <p className="text-[11px] text-[#536563] uppercase">{userRole}</p>
                  </div>
                  <Link
                    href="/admin/store-profile"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3.5 py-2 hover:bg-[#F5F7F8] text-[#172B29]"
                  >
                    Store Profile
                  </Link>
                  <Link
                    href="/admin/settings"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3.5 py-2 hover:bg-[#F5F7F8] text-[#172B29]"
                  >
                    Settings &amp; Password
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full text-left px-3.5 py-2 hover:bg-rose-50 text-[#C43D42] font-semibold"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-5 md:px-6 xl:px-8">
          <div className="mx-auto w-full max-w-[1600px] min-w-0">{children}</div>
        </main>
      </div>

      {/* Global Search Modal (Ctrl/Cmd + K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center pt-20 p-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl border border-[#E3E9E7] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E3E9E7]">
              <Search className="w-4 h-4 text-[#007D69]" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search medicine name, SKU, batch, category, or admin page..."
                className="flex-1 text-sm text-[#172B29] focus:outline-none"
              />
              {searching && <RefreshCw className="w-4 h-4 animate-spin text-[#007D69]" />}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-xs text-[#536563] px-1.5 py-0.5 border rounded"
              >
                Esc
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-3 space-y-3 text-sm">
              {!searchQuery.trim() ? (
                <p className="text-xs text-[#536563] text-center py-6">
                  Type to search medicines, SKUs, batches, categories, or admin pages.
                </p>
              ) : (
                <>
                  {matchingPages.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold text-[#536563] uppercase px-2 mb-1">Admin Pages</p>
                      {matchingPages.map((p) => (
                        <Link
                          key={p.id}
                          href={p.href}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F5F7F8]"
                        >
                          <span className="font-semibold text-[#172B29]">
                            {lang === 'hi' ? p.labelHi : p.labelEn}
                          </span>
                          <span className="text-xs text-[#536563]">{p.href}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {searchResults && searchResults.medicines.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold text-[#536563] uppercase px-2 mb-1">Medicines</p>
                      {searchResults.medicines.map((m) => (
                        <Link
                          key={m.id}
                          href={`/admin/medicines/${m.id}/edit`}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F5F7F8]"
                        >
                          <span className="font-semibold text-[#172B29]">{m.medicineName}</span>
                          <span className="text-xs text-[#536563]">{m.sku} · {m.packSize}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {searchResults && searchResults.batches.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold text-[#536563] uppercase px-2 mb-1">Batches</p>
                      {searchResults.batches.map((b) => (
                        <Link
                          key={b.id}
                          href={`/admin/stock?q=${encodeURIComponent(b.batchNo)}`}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[#F5F7F8]"
                        >
                          <span className="font-semibold text-[#172B29]">Batch {b.batchNo}</span>
                          <span className="text-xs text-[#536563]">Qty: {b.quantity}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {searchResults && searchResults.categories.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold text-[#536563] uppercase px-2 mb-1">Categories</p>
                      {searchResults.categories.map((c) => (
                        <Link
                          key={c.id}
                          href={`/admin/medicines?category=${encodeURIComponent(c.slug)}`}
                          onClick={() => setSearchOpen(false)}
                          className="block px-3 py-2 rounded-xl hover:bg-[#F5F7F8] font-medium text-[#172B29]"
                        >
                          {c.name}
                        </Link>
                      ))}
                    </div>
                  )}
                  {matchingPages.length === 0 &&
                    searchResults &&
                    searchResults.medicines.length === 0 &&
                    searchResults.batches.length === 0 &&
                    searchResults.categories.length === 0 && (
                      <p className="text-xs text-[#536563] text-center py-6">No matching records.</p>
                    )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
