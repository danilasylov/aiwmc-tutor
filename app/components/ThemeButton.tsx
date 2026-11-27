'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../lib/theme';
import type { Theme } from '../lib/theme';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Светлая тема' },
  { value: 'dark', label: 'Тёмная тема' },
  { value: 'system', label: 'Как в системе' },
];

/**
 * Кнопка «Тема» вне читалки (библиотека и т.п.) — то же хранилище темы, что и панель «Aa»
 * в шапке чтения (app/lib/theme.ts, ReadingSettings.tsx), но без размера текста: вне читалки
 * настраивать нечего. Кнопка-переключатель — .btn.outline: обводка вместо заливки акцентом,
 * рядом с залитой .btn «Добавить книгу».
 */
export default function ThemeButton() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div className="theme-picker" ref={wrapRef}>
      <button
        type="button"
        className="btn outline"
        aria-label="Тема оформления"
        onClick={() => setOpen((v) => !v)}
      >
        Тема
      </button>

      {open && (
        <div className="reading-settings-panel">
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
