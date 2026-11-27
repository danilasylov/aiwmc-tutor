'use client';

import { useEffect, useState } from 'react';
import DashboardView from '../components/DashboardView';
import type { DashboardStats } from '../lib/stats';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/stats')
      .then((r) => (r.ok ? (r.json() as Promise<DashboardStats>) : null))
      .then((data) => {
        if (alive) setStats(data);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!stats) return <main className="toc"><p className="author">Загрузка…</p></main>;

  return (
    <main className="toc">
      <h1>Дашборд</h1>
      <DashboardView stats={stats} />
    </main>
  );
}
