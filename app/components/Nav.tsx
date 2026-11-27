'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { dueFrom, useSavedWords } from '../lib/vocab';
import { useRole } from '../lib/me';

function hidden(pathname: string): boolean {
  return (
    pathname.startsWith('/read/') ||
    pathname === '/login' ||
    pathname.startsWith('/invite') ||
    pathname.startsWith('/legal')
  );
}

export default function Nav() {
  const pathname = usePathname();
  // Проверка до вызова хуков внутри NavBar: на странице входа сессии ещё нет,
  // и запрашивать оттуда список слов незачем — вернётся 401.
  if (hidden(pathname)) return null;
  return <NavBar pathname={pathname} />;
}

function NavBar({ pathname }: { pathname: string }) {
  const words = useSavedWords();
  const due = words ? dueFrom(words).length : 0;
  const role = useRole();

  const navRef = useRef<HTMLElement>(null);
  const navOffset = useRef(0);

  // Nav — общий компонент в layout.tsx, а не пересоздаётся на каждой странице: без этого
  // переход на новую страницу, пока шапка спрятана, оставлял бы её спрятанной до первого
  // скролла там.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    navOffset.current = 0;
    nav.style.top = '0px';
  }, [pathname]);

  // Высота .nav не постоянна — на узком экране ссылки переносятся на вторую строку (см.
  // globals.css). Меряем её по-настоящему и держим в CSS-переменной --nav-height: на неё
  // ссылается и .nav-spacer (место в потоке страницы под теперь-fixed шапку), и сама .grammar
  // -side, чтобы не прилипать под шапкой. ResizeObserver, а не только эффект на mount, — при
  // переносе ссылок на вторую строку (изменении ширины окна) высота меняется без размонтирования.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      document.documentElement.style.setProperty('--nav-height', `${nav.offsetHeight}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(nav);
    return () => ro.disconnect();
  }, []);

  // Та же механика, что и у шапки чтения (.chapter-head, Reader.tsx): смещение на каждый кадр
  // скролла равно самому скроллу с прошлого кадра — шапка едет 1:1 со скоростью жеста, а не
  // подъезжает следом по таймеру. Через style.top напрямую, а не через CSS-transition/state.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY;
        lastY = y;
        navOffset.current =
          y <= 0 ? 0 : Math.min(0, Math.max(-nav.offsetHeight, navOffset.current - delta));
        nav.style.top = `${navOffset.current}px`;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <nav className="nav" ref={navRef}>
        <Link href="/" className={pathname === '/' ? 'active' : ''}>
          Библиотека
        </Link>
        {/* Число к повторению переехало сюда с вкладки «Повторение» (убрана 2026-09-10):
            тренажёр живёт внутри «Моих слов», и бейдж должен стоять на той ссылке, которая
            к нему ведёт. Отдельным разделом повторение выглядело местом со своим
            содержанием, которого у него нет: это действие над списком слов. */}
        <Link href="/words" className={pathname.startsWith('/words') ? 'active' : ''}>
          Мои слова{due > 0 ? ` (${due})` : ''}
        </Link>
        <Link href="/grammar" className={pathname.startsWith('/grammar') ? 'active' : ''}>
          Грамматика
        </Link>
        <Link href="/dashboard" className={pathname === '/dashboard' ? 'active' : ''}>
          Дашборд
        </Link>
        {role === 'admin' && (
          <Link href="/teach" className={pathname.startsWith('/teach') ? 'active' : ''}>
            Мои ученики
          </Link>
        )}
        <Link href="/account" className={pathname === '/account' ? 'active' : ''}>Аккаунт</Link>
      </nav>
      <div className="nav-spacer" aria-hidden />
    </>
  );
}
