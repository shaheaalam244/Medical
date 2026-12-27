export function getCurrentIstWeekday(): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
  })
    .format(new Date())
    .toLowerCase();
}

export function computeIstOpenStatus(
  openTime24?: string,
  closeTime24?: string,
  weeklyHolidays?: string,
  specialClosures?: string
): 'open' | 'closed' | null {
  const matchOpen = /^(\d{1,2}):(\d{2})$/.exec((openTime24 || '').trim());
  const matchClose = /^(\d{1,2}):(\d{2})$/.exec((closeTime24 || '').trim());
  if (!matchOpen || !matchClose) return null;

  const openMins = Number(matchOpen[1]) * 60 + Number(matchOpen[2]);
  const closeMins = Number(matchClose[1]) * 60 + Number(matchClose[2]);
  if (Number.isNaN(openMins) || Number.isNaN(closeMins)) return null;

  const now = new Date();
  const istDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const istWeekday = getCurrentIstWeekday();
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(timeParts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(timeParts.find((p) => p.type === 'minute')?.value ?? '0');
  const currentMins = (hour === 24 ? 0 : hour) * 60 + minute;

  const holidays = (weeklyHolidays || '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (holidays.includes(istWeekday)) return 'closed';

  const closures = (specialClosures || '')
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  if (closures.includes(istDate)) return 'closed';

  if (closeMins >= openMins) {
    return currentMins >= openMins && currentMins < closeMins ? 'open' : 'closed';
  }
  return currentMins >= openMins || currentMins < closeMins ? 'open' : 'closed';
}
