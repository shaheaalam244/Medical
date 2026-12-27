import type React from 'react';
import {
  LayoutDashboard,
  Pill,
  Tag,
  Package,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Store,
  ShieldCheck,
  UserCheck,
  Home,
  QrCode,
  HelpCircle,
  Users,
  Activity,
  Settings,
} from 'lucide-react';

export type AdminRole = 'owner' | 'manager' | 'staff';

export interface AdminNavItem {
  id: string;
  groupKey: string;
  href: string;
  labelEn: string;
  labelHi: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: AdminRole[];
  exact?: boolean;
  matchPrefixes?: string[];
  excludePrefixes?: string[];
}

export interface AdminNavGroup {
  key: string;
  titleEn: string;
  titleHi: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    key: 'overview',
    titleEn: 'OVERVIEW',
    titleHi: 'मुख्य',
    items: [
      {
        id: 'dashboard',
        groupKey: 'overview',
        href: '/admin',
        labelEn: 'Dashboard',
        labelHi: 'डैशबोर्ड',
        icon: LayoutDashboard,
        exact: true,
      },
    ],
  },
  {
    key: 'medicines',
    titleEn: 'MEDICINES',
    titleHi: 'दवाइयाँ',
    items: [
      {
        id: 'medicines',
        groupKey: 'medicines',
        href: '/admin/medicines',
        labelEn: 'Medicines',
        labelHi: 'दवाइयाँ',
        icon: Pill,
        matchPrefixes: ['/admin/medicines', '/admin/inventory'],
      },
      {
        id: 'categories',
        groupKey: 'medicines',
        href: '/admin/categories',
        labelEn: 'Categories',
        labelHi: 'श्रेणियाँ',
        icon: Tag,
        roles: ['owner', 'manager'],
      },
    ],
  },
  {
    key: 'stock',
    titleEn: 'STOCK',
    titleHi: 'स्टॉक',
    items: [
      {
        id: 'stock',
        groupKey: 'stock',
        href: '/admin/stock',
        labelEn: 'Update Stock',
        labelHi: 'स्टॉक अपडेट',
        icon: Package,
        exact: true,
      },
      {
        id: 'low-stock',
        groupKey: 'stock',
        href: '/admin/stock/low-stock',
        labelEn: 'Low Stock',
        labelHi: 'कम स्टॉक',
        icon: AlertCircle,
        matchPrefixes: ['/admin/stock/low-stock'],
      },
      {
        id: 'expiry-alerts',
        groupKey: 'stock',
        href: '/admin/expiry-alerts',
        labelEn: 'Expiry Alerts',
        labelHi: 'एक्सपायरी अलर्ट',
        icon: AlertTriangle,
      },
      {
        id: 'weekly-review',
        groupKey: 'stock',
        href: '/admin/weekly-review',
        labelEn: 'Weekly Review',
        labelHi: 'साप्ताहिक समीक्षा',
        icon: CheckCircle2,
        roles: ['owner', 'manager'],
        matchPrefixes: ['/admin/weekly-review', '/admin/review'],
      },
    ],
  },
  {
    key: 'data',
    titleEn: 'DATA',
    titleHi: 'डेटा',
    items: [
      {
        id: 'reports',
        groupKey: 'data',
        href: '/admin/reports',
        labelEn: 'Reports',
        labelHi: 'रिपोर्ट',
        icon: FileText,
        roles: ['owner', 'manager'],
      },
    ],
  },
  {
    key: 'store',
    titleEn: 'STORE',
    titleHi: 'स्टोर',
    items: [
      {
        id: 'store-profile',
        groupKey: 'store',
        href: '/admin/store-profile',
        labelEn: 'Store Profile',
        labelHi: 'स्टोर प्रोफ़ाइल',
        icon: Store,
        roles: ['owner', 'manager'],
        matchPrefixes: ['/admin/store-profile', '/admin/profile'],
      },
      {
        id: 'licences',
        groupKey: 'store',
        href: '/admin/licences',
        labelEn: 'Drug Licences',
        labelHi: 'दवा लाइसेंस',
        icon: ShieldCheck,
        roles: ['owner', 'manager'],
      },
      {
        id: 'pharmacists',
        groupKey: 'store',
        href: '/admin/pharmacists',
        labelEn: 'Pharmacists',
        labelHi: 'फार्मासिस्ट',
        icon: UserCheck,
        roles: ['owner', 'manager'],
      },
    ],
  },
  {
    key: 'website',
    titleEn: 'WEBSITE',
    titleHi: 'वेबसाइट',
    items: [
      {
        id: 'homepage',
        groupKey: 'website',
        href: '/admin/homepage',
        labelEn: 'Homepage',
        labelHi: 'होमपेज',
        icon: Home,
        roles: ['owner', 'manager'],
      },
      {
        id: 'qr',
        groupKey: 'website',
        href: '/admin/qr',
        labelEn: 'QR Code',
        labelHi: 'QR कोड',
        icon: QrCode,
      },
      {
        id: 'faqs',
        groupKey: 'website',
        href: '/admin/faqs',
        labelEn: 'FAQs',
        labelHi: 'सवाल-जवाब',
        icon: HelpCircle,
        roles: ['owner', 'manager'],
      },
    ],
  },
  {
    key: 'admin',
    titleEn: 'ADMINISTRATION',
    titleHi: 'प्रशासन',
    items: [
      {
        id: 'staff',
        groupKey: 'admin',
        href: '/admin/staff',
        labelEn: 'Staff Management',
        labelHi: 'स्टाफ प्रबंधन',
        icon: Users,
        roles: ['owner'],
      },
      {
        id: 'activity-log',
        groupKey: 'admin',
        href: '/admin/activity-log',
        labelEn: 'Activity Log',
        labelHi: 'गतिविधि लॉग',
        icon: Activity,
        roles: ['owner', 'manager'],
        matchPrefixes: ['/admin/activity-log', '/admin/activity'],
      },
      {
        id: 'settings',
        groupKey: 'admin',
        href: '/admin/settings',
        labelEn: 'Settings',
        labelHi: 'सेटिंग्स',
        icon: Settings,
        roles: ['owner'],
      },
    ],
  },
];

export const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

export function isNavItemActive(item: AdminNavItem, pathname: string): boolean {
  const cleanPath = pathname.replace(/\/+$/, '') || '/admin';
  const cleanHref = item.href.replace(/\/+$/, '');

  if (item.excludePrefixes?.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
    return false;
  }
  if (item.exact) {
    return cleanPath === cleanHref;
  }
  const prefixes = item.matchPrefixes && item.matchPrefixes.length > 0 ? item.matchPrefixes : [cleanHref];
  return prefixes.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`));
}

function getActiveNavItem(pathname: string): AdminNavItem | null {
  return ALL_ADMIN_NAV_ITEMS.find((item) => isNavItemActive(item, pathname)) || null;
}

export interface AdminRouteMeta {
  activeNavId: string | null;
  activeGroupKey: string | null;
  titleEn: string;
  titleHi: string;
  parentBreadcrumb?: {
    labelEn: string;
    labelHi: string;
    href: string;
  };
}

export function getAdminRouteMeta(pathname: string): AdminRouteMeta {
  const cleanPath = pathname.replace(/\/+$/, '') || '/admin';

  if (cleanPath === '/admin/medicines/new' || cleanPath === '/admin/inventory/new') {
    return {
      activeNavId: 'medicines',
      activeGroupKey: 'medicines',
      titleEn: 'Add Medicine',
      titleHi: 'दवा जोड़ें',
      parentBreadcrumb: { labelEn: 'Medicines', labelHi: 'दवाइयाँ', href: '/admin/medicines' },
    };
  }

  if (
    /^\/admin\/medicines\/[^/]+\/edit$/.test(cleanPath) ||
    /^\/admin\/inventory\/[^/]+$/.test(cleanPath)
  ) {
    return {
      activeNavId: 'medicines',
      activeGroupKey: 'medicines',
      titleEn: 'Edit Medicine',
      titleHi: 'दवा संपादित करें',
      parentBreadcrumb: { labelEn: 'Medicines', labelHi: 'दवाइयाँ', href: '/admin/medicines' },
    };
  }

  if (cleanPath === '/admin/stock/low-stock') {
    return {
      activeNavId: 'low-stock',
      activeGroupKey: 'stock',
      titleEn: 'Low Stock',
      titleHi: 'कम स्टॉक',
      parentBreadcrumb: { labelEn: 'Update Stock', labelHi: 'स्टॉक अपडेट', href: '/admin/stock' },
    };
  }

  const matched = getActiveNavItem(cleanPath);
  if (matched) {
    return {
      activeNavId: matched.id,
      activeGroupKey: matched.groupKey,
      titleEn: matched.labelEn,
      titleHi: matched.labelHi,
    };
  }

  return {
    activeNavId: null,
    activeGroupKey: null,
    titleEn: 'Admin',
    titleHi: 'प्रशासन',
  };
}
