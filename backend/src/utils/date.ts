export function formatIstDateTime(date: Date | string | null | undefined): string {
  if (!date) return 'Not yet reviewed';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d) + ' IST'
  );
}

export function formatIstDateOnly(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateOnly(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export interface ReviewStatusInfo {
  lastReviewedAt: string | null;
  lastReviewedAtIst: string | null;
  lastInventoryUpdatedAt: string | null;
  lastInventoryUpdatedAtIst: string | null;
  daysSinceReview: number | null;
  daysRemaining: number | null;
  reviewIntervalDays: number;
  reminderDays: number[];
  isStale: boolean;
  isReminderDue: boolean;
  reminderStage: 'none' | 'due_in_2' | 'due_tomorrow' | 'due_today' | 'overdue' | 'pending_first';
  reminderMessage: string | null;
  dueDate: string | null;
  dueDateIst: string | null;
}

export function computeReviewStatus(
  lastReviewedAt: Date | null | undefined,
  reviewIntervalDays = 7,
  reminderDays = [5, 6],
  lastInventoryUpdatedAt?: Date | null | undefined
): ReviewStatusInfo {
  const invIso = lastInventoryUpdatedAt ? lastInventoryUpdatedAt.toISOString() : null;
  const invIst = lastInventoryUpdatedAt ? formatIstDateTime(lastInventoryUpdatedAt) : null;

  if (!lastReviewedAt) {
    return {
      lastReviewedAt: null,
      lastReviewedAtIst: null,
      lastInventoryUpdatedAt: invIso,
      lastInventoryUpdatedAtIst: invIst,
      daysSinceReview: null,
      daysRemaining: null,
      reviewIntervalDays,
      reminderDays,
      isStale: true,
      isReminderDue: true,
      reminderStage: 'pending_first',
      reminderMessage: 'First weekly stock review is pending.',
      dueDate: null,
      dueDateIst: null,
    };
  }

  const now = Date.now();
  const diffMs = Math.max(0, now - lastReviewedAt.getTime());
  const daysSince = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const daysRemaining = reviewIntervalDays - daysSince;
  const due = new Date(lastReviewedAt.getTime() + reviewIntervalDays * 24 * 60 * 60 * 1000);

  let reminderStage: ReviewStatusInfo['reminderStage'] = 'none';
  let reminderMessage: string | null = null;
  if (daysSince > reviewIntervalDays) {
    reminderStage = 'overdue';
    reminderMessage = 'Your weekly stock review is overdue.';
  } else if (daysSince === reviewIntervalDays) {
    reminderStage = 'due_today';
    reminderMessage = 'Your weekly stock review is due today.';
  } else if (daysSince === reviewIntervalDays - 1) {
    reminderStage = 'due_tomorrow';
    reminderMessage = 'Your weekly stock review is due tomorrow.';
  } else if (daysSince === reviewIntervalDays - 2 || reminderDays.includes(daysSince)) {
    reminderStage = 'due_in_2';
    reminderMessage = `Your weekly stock review is due in ${Math.max(1, daysRemaining)} days.`;
  }

  return {
    lastReviewedAt: lastReviewedAt.toISOString(),
    lastReviewedAtIst: formatIstDateTime(lastReviewedAt),
    lastInventoryUpdatedAt: invIso,
    lastInventoryUpdatedAtIst: invIst,
    daysSinceReview: daysSince,
    daysRemaining,
    reviewIntervalDays,
    reminderDays,
    isStale: daysSince >= reviewIntervalDays,
    isReminderDue: reminderDays.includes(daysSince) || daysSince >= reviewIntervalDays,
    reminderStage,
    reminderMessage,
    dueDate: due.toISOString(),
    dueDateIst: formatIstDateOnly(due),
  };
}
