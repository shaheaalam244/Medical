import { PharmacistDutySchedule } from '@/types/api';

export const QUALIFICATION_OPTIONS = [
  {
    value: 'D.Pharm',
    label: 'D.Pharm',
    descEn: 'Diploma in Pharmacy',
    descHi: 'फार्मेसी में डिप्लोमा',
  },
  {
    value: 'B.Pharm',
    label: 'B.Pharm',
    descEn: 'Bachelor of Pharmacy',
    descHi: 'फार्मेसी में स्नातक',
  },
  {
    value: 'M.Pharm',
    label: 'M.Pharm',
    descEn: 'Master of Pharmacy',
    descHi: 'फार्मेसी में स्नातकोत्तर',
  },
  {
    value: 'Pharm.D',
    label: 'Pharm.D',
    descEn: 'Doctor of Pharmacy',
    descHi: 'डॉक्टर ऑफ फार्मेसी',
  },
];

export const DAYS_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const DAY_LABELS: Record<string, { en: string; hi: string; shortEn: string; shortHi: string }> = {
  Mon: { en: 'Monday', hi: 'सोमवार', shortEn: 'Mon', shortHi: 'सोम' },
  Tue: { en: 'Tuesday', hi: 'मंगलवार', shortEn: 'Tue', shortHi: 'मंगल' },
  Wed: { en: 'Wednesday', hi: 'बुधवार', shortEn: 'Wed', shortHi: 'बुध' },
  Thu: { en: 'Thursday', hi: 'गुरुवार', shortEn: 'Thu', shortHi: 'गुरु' },
  Fri: { en: 'Friday', hi: 'शुक्रवार', shortEn: 'Fri', shortHi: 'शुक्र' },
  Sat: { en: 'Saturday', hi: 'शनिवार', shortEn: 'Sat', shortHi: 'शनि' },
  Sun: { en: 'Sunday', hi: 'रविवार', shortEn: 'Sun', shortHi: 'रवि' },
};

export function createDefaultDutySchedule(): PharmacistDutySchedule {
  return {
    mode: 'same',
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    startTime: '09:00',
    endTime: '17:00',
    dayTimings: {
      Mon: { enabled: true, start: '09:00', end: '17:00' },
      Tue: { enabled: true, start: '09:00', end: '17:00' },
      Wed: { enabled: true, start: '09:00', end: '17:00' },
      Thu: { enabled: true, start: '09:00', end: '17:00' },
      Fri: { enabled: true, start: '09:00', end: '17:00' },
      Sat: { enabled: true, start: '09:00', end: '17:00' },
      Sun: { enabled: false, start: '09:00', end: '17:00' },
    },
    showOnPublicWebsite: true,
  };
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function buildReadableScheduleLines(
  schedule: PharmacistDutySchedule | null | undefined,
  lang: 'en' | 'hi'
): { daysText: string; timeText: string }[] {
  if (!schedule) return [];
  if (schedule.mode === 'same') {
    const enabled = DAYS_ORDER.filter((d) => schedule.workingDays.includes(d));
    const off = DAYS_ORDER.filter((d) => !schedule.workingDays.includes(d));
    const lines: { daysText: string; timeText: string }[] = [];
    if (enabled.length > 0) {
      let daysText = enabled.map((d) => (lang === 'hi' ? DAY_LABELS[d].hi : DAY_LABELS[d].en)).join(', ');
      if (enabled.length === 7) {
        daysText = lang === 'hi' ? 'सोमवार – रविवार' : 'Monday – Sunday';
      } else if (enabled.length === 6 && !enabled.includes('Sun')) {
        daysText = lang === 'hi' ? 'सोमवार – शनिवार' : 'Monday – Saturday';
      } else if (enabled.length === 5 && !enabled.includes('Sat') && !enabled.includes('Sun')) {
        daysText = lang === 'hi' ? 'सोमवार – शुक्रवार' : 'Monday – Friday';
      }
      lines.push({
        daysText,
        timeText: `${formatTime12h(schedule.startTime)} – ${formatTime12h(schedule.endTime)}`,
      });
    }
    if (off.length > 0) {
      lines.push({
        daysText: off.map((d) => (lang === 'hi' ? DAY_LABELS[d].hi : DAY_LABELS[d].en)).join(', '),
        timeText: lang === 'hi' ? 'साप्ताहिक अवकाश' : 'Weekly Off',
      });
    }
    return lines;
  }

  return DAYS_ORDER.map((d) => {
    const t = schedule.dayTimings?.[d];
    const daysText = lang === 'hi' ? DAY_LABELS[d].hi : DAY_LABELS[d].en;
    if (!t || !t.enabled) {
      return { daysText, timeText: lang === 'hi' ? 'साप्ताहिक अवकाश' : 'Weekly Off' };
    }
    return { daysText, timeText: `${formatTime12h(t.start)} – ${formatTime12h(t.end)}` };
  });
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export interface ScheduledDutyStatus {
  kind: 'scheduled_now' | 'upcoming' | 'ended' | 'weekly_off';
  en: string;
  hi: string;
  badgeClass: string;
}

export function getScheduledDutyStatus(
  schedule: PharmacistDutySchedule | null | undefined
): ScheduledDutyStatus | null {
  if (!schedule) return null;

  // Compute current day and time in Asia/Kolkata
  const now = new Date();
  const istParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekday = istParts.find((p) => p.type === 'weekday')?.value || 'Mon';
  const hour = Number(istParts.find((p) => p.type === 'hour')?.value || '0') % 24;
  const minute = Number(istParts.find((p) => p.type === 'minute')?.value || '0');
  const currentMins = hour * 60 + minute;

  const dayKey = DAYS_ORDER.find((d) => d === weekday) || 'Mon';
  const prevIdx = (DAYS_ORDER.indexOf(dayKey) + 6) % 7;
  const prevDayKey = DAYS_ORDER[prevIdx];

  const getTimingForDay = (d: string): { enabled: boolean; start: string; end: string } => {
    if (schedule.mode === 'same') {
      return {
        enabled: schedule.workingDays.includes(d),
        start: schedule.startTime,
        end: schedule.endTime,
      };
    }
    return schedule.dayTimings?.[d] || { enabled: false, start: '09:00', end: '17:00' };
  };

  // Check if yesterday's overnight shift spills into today
  const prevTiming = getTimingForDay(prevDayKey);
  if (prevTiming.enabled) {
    const pStart = parseMinutes(prevTiming.start);
    const pEnd = parseMinutes(prevTiming.end);
    if (pEnd <= pStart && currentMins < pEnd) {
      return {
        kind: 'scheduled_now',
        en: 'Scheduled now',
        hi: 'अभी ड्यूटी समय',
        badgeClass: 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]',
      };
    }
  }

  const todayTiming = getTimingForDay(dayKey);
  if (!todayTiming.enabled) {
    return {
      kind: 'weekly_off',
      en: 'Weekly off',
      hi: 'साप्ताहिक अवकाश',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }

  const startMins = parseMinutes(todayTiming.start);
  const endMins = parseMinutes(todayTiming.end);
  const isOvernight = endMins <= startMins;

  if (isOvernight) {
    if (currentMins >= startMins) {
      return {
        kind: 'scheduled_now',
        en: 'Scheduled now',
        hi: 'अभी ड्यूटी समय',
        badgeClass: 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]',
      };
    }
    const startLabel = formatTime12h(todayTiming.start);
    return {
      kind: 'upcoming',
      en: `Shift starts at ${startLabel}`,
      hi: `शिफ्ट ${startLabel} बजे शुरू`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }

  if (currentMins >= startMins && currentMins < endMins) {
    return {
      kind: 'scheduled_now',
      en: 'Scheduled now',
      hi: 'अभी ड्यूटी समय',
      badgeClass: 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]',
    };
  }
  if (currentMins < startMins) {
    const startLabel = formatTime12h(todayTiming.start);
    return {
      kind: 'upcoming',
      en: `Shift starts at ${startLabel}`,
      hi: `शिफ्ट ${startLabel} बजे शुरू`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }

  return {
    kind: 'ended',
    en: 'Shift ended',
    hi: 'शिफ्ट समाप्त',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  };
}

export function getRenewalReminder(renewalIso: string | null | undefined): {
  en: string;
  hi: string;
  badgeClass: string;
} | null {
  if (!renewalIso) return null;
  const due = new Date(renewalIso);
  if (Number.isNaN(due.getTime())) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueStart = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const days = Math.round((dueStart - todayStart) / 86400000);

  if (days < 0) {
    return {
      en: `Renewal due (${Math.abs(days)}d ago)`,
      hi: `नवीनीकरण देय (${Math.abs(days)} दिन पहले)`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (days <= 30) {
    return {
      en: days === 0 ? 'Renewal due today' : `Renewal in ${days}d`,
      hi: days === 0 ? 'नवीनीकरण आज देय' : `${days} दिनों में नवीनीकरण`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (days <= 90) {
    return {
      en: `Renewal in ${days}d`,
      hi: `${days} दिनों में नवीनीकरण`,
      badgeClass: 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]',
    };
  }
  return null;
}
