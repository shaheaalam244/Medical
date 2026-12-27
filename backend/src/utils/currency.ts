export function rupeesToPaise(value: number | string): number | null {
  const cleaned = typeof value === 'string' ? value.replace(/[₹,\s]/g, '').trim() : String(value);
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function paiseToRupeesString(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rem = Math.abs(paise % 100);
  return `${whole}.${rem.toString().padStart(2, '0')}`;
}

export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
