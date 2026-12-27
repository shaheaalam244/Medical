import { z } from 'zod';

function normalizeSingleLine(value: string): string {
  return value
    .replace(/\u00A0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function normalizeMultiline(value: string): string {
  return value
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function zCleanString(opts?: { min?: number; max?: number; message?: string }) {
  let schema = z.string();
  if (opts?.min !== undefined) {
    schema = schema.min(opts.min, opts.message);
  }
  if (opts?.max !== undefined) {
    schema = schema.max(opts.max);
  }
  return z.preprocess((v) => (typeof v === 'string' ? normalizeSingleLine(v) : v), schema);
}

export function zCleanMultiline(opts?: { min?: number; max?: number; message?: string }) {
  let schema = z.string();
  if (opts?.min !== undefined) {
    schema = schema.min(opts.min, opts.message);
  }
  if (opts?.max !== undefined) {
    schema = schema.max(opts.max);
  }
  return z.preprocess((v) => (typeof v === 'string' ? normalizeMultiline(v) : v), schema);
}
