'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../lib/theme';
import type { Theme } from '../lib/theme';

interface Props {
  canGrow: boolean;
  canShrink: boolean;
  onGrow: () => void;
  onShrink: () => void;
}

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Светлая тема' },
  { value: 'dark', label: 'Тёмная тема' },
  { value: 'system', label: 'Как в системе' },
];

/** Кнопка «Aa» в шапке чтения открывает панель с размером текста и темой оформления. */
export default function ReadingSettings({ canGrow, canShrink, onGrow, onShrink }: Props) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div className="reading-settings" ref={panelRef}>
      <button
        type="button"
        className="reading-settings-toggle"
        aria-label="Настройки чтения"
        onClick={() => setOpen((v) => !v)}
      >
        Aa
      </button>

      {open && (
        <div className="reading-settings-panel">
          <div className="reading-settings-row">
            <span>Размер текста</span>
            <div className="reading-settings-size">
              <button type="button" onClick={onShrink} disabled={!canShrink} aria-label="Меньше">
                A−
              </button>
              <button type="button" onClick={onGrow} disabled={!canGrow} aria-label="Больше">
                A+
              </button>
            </div>
          </div>

          <div className="reading-settings-row">
            <span>Тема</span>
            <div className="reading-settings-theme">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  className={theme === t.value ? `swatch ${t.value} on` : `swatch ${t.value}`}
                  aria-label={t.label}
                  aria-pressed={theme === t.value}
                  title={t.label}
                  onClick={() => setTheme(t.value)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
