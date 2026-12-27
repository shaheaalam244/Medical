'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface CustomSelectOption {
  value: string;
  label: string;
  count?: number;
}

interface CustomSelectProps {
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}

export function CustomSelect({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = options.findIndex((o) => o.value === value);
        setActiveIndex(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = options.findIndex((o) => o.value === value);
        setActiveIndex(idx >= 0 ? idx : 0);
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) {
        onChange(opt.value);
        setOpen(false);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className={`h-[42px] w-full min-w-[165px] px-3.5 rounded-[12px] border text-sm font-medium bg-white text-[#142F2D] inline-flex items-center justify-between gap-2.5 transition-all focus:outline-none ${
          open
            ? 'border-[#007D69] ring-2 ring-[#007D69]/15'
            : 'border-[#E2EAE6] hover:border-[#B8D4CA]'
        }`}
      >
        <span className="truncate">
          {selectedOption?.label}
          {typeof selectedOption?.count === 'number' ? ` (${selectedOption.count})` : ''}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#007D69] shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 mt-1.5 min-w-full w-max max-w-[280px] max-h-64 overflow-y-auto bg-white border border-[#DCE6E1] rounded-[12px] shadow-lg py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isFocused = idx === activeIndex;
            return (
              <li
                key={opt.value || '__all__'}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`mx-1.5 px-3 py-2 rounded-[8px] text-sm cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-[#E5F6F1] text-[#007D69] font-semibold'
                    : isFocused
                      ? 'bg-[#F5FAF8] text-[#142F2D]'
                      : 'text-[#142F2D] hover:bg-[#F5FAF8]'
                }`}
              >
                <span className="truncate">
                  {opt.label}
                  {typeof opt.count === 'number' ? ` (${opt.count})` : ''}
                </span>
                {isSelected && <Check className="w-4 h-4 text-[#007D69] shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
