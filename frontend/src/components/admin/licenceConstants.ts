import { LicenceRegulatoryStatus } from '@/types/api';

export interface LicenceTypeOption {
  value: string;
  label: string;
  descriptionEn: string;
  descriptionHi: string;
}

export const LICENCE_TYPE_OPTIONS: LicenceTypeOption[] = [
  {
    value: 'Form 20 · Retail Drug Licence',
    label: 'Form 20 · Retail Drug Licence',
    descriptionEn: 'Drugs and Cosmetics Rules, 1945 — Retail sale of drugs other than Schedule C, C(1) and X.',
    descriptionHi: 'औषधि एवं प्रसाधन नियम, 1945 — अनुसूची C, C(1) व X के अलावा अन्य दवाओं की खुदरा बिक्री।',
  },
  {
    value: 'Form 21 · Schedule C & C1 Retail',
    label: 'Form 21 · Schedule C & C1 Retail',
    descriptionEn: 'Drugs and Cosmetics Rules, 1945 — Retail sale of biological and special products (Schedule C & C1).',
    descriptionHi: 'औषधि एवं प्रसाधन नियम, 1945 — जैविक एवं विशेष उत्पादों (अनुसूची C व C1) की खुदरा बिक्री।',
  },
  {
    value: 'Form 20B · Wholesale Drug Licence',
    label: 'Form 20B · Wholesale Drug Licence',
    descriptionEn: 'Drugs and Cosmetics Rules, 1945 — Wholesale distribution of drugs other than Schedule C, C(1) and X.',
    descriptionHi: 'औषधि एवं प्रसाधन नियम, 1945 — अनुसूची C, C(1) व X के अलावा अन्य दवाओं का थोक वितरण।',
  },
  {
    value: 'Form 21B · Schedule C & C1 Wholesale',
    label: 'Form 21B · Schedule C & C1 Wholesale',
    descriptionEn: 'Drugs and Cosmetics Rules, 1945 — Wholesale distribution of Schedule C & C(1) biological products.',
    descriptionHi: 'औषधि एवं प्रसाधन नियम, 1945 — अनुसूची C व C(1) जैविक उत्पादों का थोक वितरण।',
  },
  {
    value: 'Form 20F · Schedule X Retail Drug Licence',
    label: 'Form 20F · Schedule X Retail Drug Licence',
    descriptionEn: 'Drugs and Cosmetics Rules, 1945 — Retail sale of Schedule X narcotic and psychotropic drugs.',
    descriptionHi: 'औषधि एवं प्रसाधन नियम, 1945 — अनुसूची X दवाओं की खुदरा बिक्री।',
  },
  {
    value: 'Form 20C · Homoeopathic Retail Licence',
    label: 'Form 20C · Homoeopathic Retail Licence',
    descriptionEn: 'Drugs and Cosmetics Rules, 1945 — Retail sale of homoeopathic medicines.',
    descriptionHi: 'औषधि एवं प्रसाधन नियम, 1945 — होम्योपैथिक दवाओं की खुदरा बिक्री।',
  },
  {
    value: 'Form 21C · Licence Renewal Certificate',
    label: 'Form 21C · Licence Renewal Certificate',
    descriptionEn: 'Certificate of renewal for retail or wholesale drug licences under Rule 63.',
    descriptionHi: 'नियम 63 के अंतर्गत खुदरा या थोक औषधि लाइसेंस का नवीनीकरण प्रमाणपत्र।',
  },
  {
    value: 'FSSAI Registration / Licence',
    label: 'FSSAI Registration / Licence',
    descriptionEn: 'Food Safety and Standards Authority of India — Nutraceuticals, health supplements and infant nutrition.',
    descriptionHi: 'भारतीय खाद्य सुरक्षा एवं मानक प्राधिकरण — न्यूट्रास्यूटिकल्स व स्वास्थ्य पूरक।',
  },
  {
    value: 'GST Registration Certificate',
    label: 'GST Registration Certificate',
    descriptionEn: 'Goods and Services Tax registration for pharmacy business compliance.',
    descriptionHi: 'फार्मेसी व्यवसाय अनुपालन हेतु जीएसटी पंजीकरण प्रमाणपत्र।',
  },
];

export const ARCHIVE_REASON_OPTIONS = [
  {
    value: 'Replaced by another licence',
    en: 'Replaced by another licence',
    hi: 'दूसरे लाइसेंस द्वारा प्रतिस्थापित',
  },
  {
    value: 'No longer in use',
    en: 'No longer in use',
    hi: 'अब उपयोग में नहीं है',
  },
  {
    value: 'Entered by mistake',
    en: 'Entered by mistake',
    hi: 'गलती से दर्ज किया गया',
  },
  {
    value: 'Other',
    en: 'Other',
    hi: 'अन्य',
  },
] as const;

export const STATUS_META: Record<
  LicenceRegulatoryStatus,
  {
    en: string;
    hi: string;
    badgeClass: string;
  }
> = {
  active: {
    en: 'Active',
    hi: 'सक्रिय',
    badgeClass: 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]',
  },
  pending_verification: {
    en: 'Pending Verification',
    hi: 'सत्यापन लंबित',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  suspended: {
    en: 'Suspended',
    hi: 'निलंबित',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  expired: {
    en: 'Expired',
    hi: 'समाप्त',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  cancelled: {
    en: 'Cancelled',
    hi: 'रद्द',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export interface RetentionReminder {
  level: 'overdue' | 'within_7' | 'within_30' | 'within_90' | 'normal';
  daysRemaining: number;
  en: string;
  hi: string;
  badgeClass: string;
}

export function getRetentionFeeReminder(dueIso: string | null): RetentionReminder | null {
  if (!dueIso) return null;
  const due = new Date(dueIso);
  if (Number.isNaN(due.getTime())) return null;

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueStart = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const days = Math.round((dueStart - todayStart) / 86400000);

  if (days < 0) {
    return {
      level: 'overdue',
      daysRemaining: days,
      en: `Overdue (${Math.abs(days)}d)`,
      hi: `अतिदेय (${Math.abs(days)} दिन)`,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }
  if (days <= 7) {
    return {
      level: 'within_7',
      daysRemaining: days,
      en: days === 0 ? 'Due today' : `Within 7 days (${days}d)`,
      hi: days === 0 ? 'आज देय' : `7 दिनों के भीतर (${days} दिन)`,
      badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    };
  }
  if (days <= 30) {
    return {
      level: 'within_30',
      daysRemaining: days,
      en: `Within 30 days (${days}d)`,
      hi: `30 दिनों के भीतर (${days} दिन)`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (days <= 90) {
    return {
      level: 'within_90',
      daysRemaining: days,
      en: `Within 90 days (${days}d)`,
      hi: `90 दिनों के भीतर (${days} दिन)`,
      badgeClass: 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]',
    };
  }
  return {
    level: 'normal',
    daysRemaining: days,
    en: '',
    hi: '',
    badgeClass: '',
  };
}

export function formatAdminDate(iso: string | null | undefined, lang: 'en' | 'hi'): string {
  if (!iso) return lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided';
  return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
