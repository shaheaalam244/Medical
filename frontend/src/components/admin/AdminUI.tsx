'use client';

import React from 'react';
import { AlertCircle, Info } from 'lucide-react';
import {
  normalizeMultiline,
  normalizeSingleLine,
  stripLeadingWhitespace,
} from '@/lib/normalize';

export function AdminPageContainer({
  variant = 'full',
  className = '',
  children,
}: {
  variant?: 'full' | 'form' | 'simpleForm' | 'settings';
  className?: string;
  children: React.ReactNode;
}) {
  const widthClass =
    variant === 'simpleForm'
      ? 'max-w-[960px]'
      : variant === 'settings'
        ? 'max-w-[1400px]'
        : variant === 'form'
          ? 'max-w-[1440px]'
          : 'max-w-[1600px]';

  return <div className={`mx-auto w-full min-w-0 ${widthClass} ${className}`}>{children}</div>;
}

export function AdminCard({
  title,
  description,
  children,
  className = '',
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-white border border-[#E2E8E5] rounded-[14px] p-5 sm:p-6 space-y-5 ${className}`}
    >
      {(title || description) && (
        <div className="border-b border-[#E2E8E5] pb-3.5">
          {title && <h3 className="text-[18px] font-semibold text-[#172B29]">{title}</h3>}
          {description && <p className="text-[13px] text-[#657572] mt-0.5">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

export function FormField({
  label,
  htmlFor,
  required,
  helper,
  tooltip,
  error,
  children,
  className = '',
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  helper?: string;
  tooltip?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#172B29] leading-snug"
      >
        <span>
          {label}
          {required && <span className="text-[#C43D42] ml-1">*</span>}
        </span>
        {tooltip && (
          <span title={tooltip} aria-label={tooltip} className="text-[#657572] cursor-help">
            <Info className="w-3.5 h-3.5" />
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-[#C43D42] flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p className="mt-1 text-[12px] text-[#657572] leading-snug">{helper}</p>
      ) : null}
    </div>
  );
}

export function TextInput(
  props: React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }
) {
  const { className = '', hasError, onChange, onBlur, onPaste, type, ...rest } = props;
  const isSensitive = type === 'password';

  return (
    <input
      {...rest}
      type={type}
      onChange={(e) => {
        if (!isSensitive) {
          const cleaned = stripLeadingWhitespace(e.target.value);
          if (cleaned !== e.target.value) {
            e.target.value = cleaned;
          }
        }
        onChange?.(e);
      }}
      onBlur={(e) => {
        if (!isSensitive) {
          const normalized = normalizeSingleLine(e.target.value);
          if (normalized !== e.target.value) {
            e.target.value = normalized;
            onChange?.(e as unknown as React.ChangeEvent<HTMLInputElement>);
          }
        }
        onBlur?.(e);
      }}
      onPaste={(e) => {
        if (!isSensitive && !rest.readOnly && !rest.disabled) {
          const pasted = e.clipboardData?.getData('text');
          if (typeof pasted === 'string') {
            e.preventDefault();
            const cleanPasted = normalizeSingleLine(pasted);
            const el = e.currentTarget;
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? el.value.length;
            const nextVal = stripLeadingWhitespace(
              el.value.slice(0, start) + cleanPasted + el.value.slice(end)
            );
            el.value = nextVal;
            onChange?.({
              ...e,
              target: el,
              currentTarget: el,
            } as unknown as React.ChangeEvent<HTMLInputElement>);
            return;
          }
        }
        onPaste?.(e);
      }}
      className={`w-full h-[42px] px-3 rounded-[9px] border bg-white text-[14px] text-[#172B29] placeholder:text-[#657572]/70 focus:outline-none focus:ring-2 focus:ring-[#007D69]/20 ${
        hasError ? 'border-[#C43D42] focus:border-[#C43D42]' : 'border-[#E2E8E5] focus:border-[#007D69]'
      } ${className}`}
    />
  );
}

export function TextAreaInput(
  props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }
) {
  const { className = '', hasError, onChange, onBlur, ...rest } = props;
  return (
    <textarea
      {...rest}
      onChange={(e) => {
        const cleaned = stripLeadingWhitespace(e.target.value);
        if (cleaned !== e.target.value) {
          e.target.value = cleaned;
        }
        onChange?.(e);
      }}
      onBlur={(e) => {
        const normalized = normalizeMultiline(e.target.value);
        if (normalized !== e.target.value) {
          e.target.value = normalized;
          onChange?.(e as unknown as React.ChangeEvent<HTMLTextAreaElement>);
        }
        onBlur?.(e);
      }}
      className={`w-full min-h-[92px] p-3 rounded-[9px] border bg-white text-[14px] text-[#172B29] placeholder:text-[#657572]/70 focus:outline-none focus:ring-2 focus:ring-[#007D69]/20 ${
        hasError ? 'border-[#C43D42] focus:border-[#C43D42]' : 'border-[#E2E8E5] focus:border-[#007D69]'
      } ${className}`}
    />
  );
}

export function SelectInput(
  props: React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }
) {
  const { className = '', hasError, children, ...rest } = props;
  return (
    <select
      {...rest}
      className={`w-full h-[44px] px-3.5 rounded-[9px] border bg-white text-[14.5px] text-[#172B29] focus:outline-none focus:ring-2 focus:ring-[#007D69]/20 ${
        hasError ? 'border-[#C43D42] focus:border-[#C43D42]' : 'border-[#E2E8E5] focus:border-[#007D69]'
      } ${className}`}
    >
      {children}
    </select>
  );
}

export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'neutral';
  children: React.ReactNode;
}) {
  const cls =
    tone === 'success'
      ? 'bg-[#D7F5E9] text-[#103C36]'
      : tone === 'warning'
        ? 'bg-amber-100 text-amber-900'
        : tone === 'danger'
          ? 'bg-rose-100 text-[#C43D42]'
          : 'bg-gray-100 text-[#536563]';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}>
      {children}
    </span>
  );
}

export function StickySaveBar({
  dirty,
  saving,
  onCancel,
  onSave,
}: {
  dirty: boolean;
  saving?: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (!dirty) return null;
  return (
    <div className="sticky bottom-4 z-30 bg-[#103B35] text-white rounded-[14px] px-5 py-3.5 shadow-xl flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-medium">You have unsaved changes.</p>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="h-[38px] px-4 rounded-lg border border-white/25 text-xs sm:text-sm font-semibold text-white hover:bg-white/10"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="h-[38px] px-5 rounded-lg bg-[#007D69] hover:bg-[#006653] text-xs sm:text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-[#E2E8E5] rounded-[14px] p-8 text-center space-y-2">
      {Icon && (
        <div className="w-10 h-10 mx-auto rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center mb-1">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <p className="text-base font-semibold text-[#172B29]">{title}</p>
      {description && <p className="text-sm text-[#657572]">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#E2E8E5] rounded-[14px] p-5 space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 bg-[#F5F7F8] rounded-lg" />
      ))}
    </div>
  );
}
