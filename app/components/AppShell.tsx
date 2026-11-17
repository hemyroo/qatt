'use client';

import type { MouseEvent, ReactNode } from 'react';

type Section = 'overview' | 'projects' | 'editor' | 'runs';
const sections: { id: Section; href: string; label: string; icon: string }[] = [
  { id: 'overview', href: '/', label: 'Обзор', icon: 'overview' },
  { id: 'projects', href: '/projects', label: 'Проекты', icon: 'projects' },
  { id: 'editor', href: '/?create=1', label: 'Новый сценарий', icon: 'editor' },
  { id: 'runs', href: '/runs', label: 'Запуски и отчёты', icon: 'runs' },
];
const paths: Record<string, string> = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  projects: 'M3 7h7l2 2h9v11H3z M3 7V4h7l2 3',
  editor: 'M12 5v14 M5 12h14',
  runs: 'M9 5l11 7-11 7z M4 5v14',
};

export default function AppShell({ active, children, sidebarContent, onNavigate }: {
  active: Section;
  children: ReactNode;
  sidebarContent?: ReactNode;
  onNavigate?: (section: 'overview' | 'editor') => void;
}) {
  function navigate(event: MouseEvent<HTMLAnchorElement>, id: Section) {
    if (!onNavigate || (id !== 'overview' && id !== 'editor') || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(id);
  }

  return <div className="shell app-shell">
    <aside className="app-sidebar">
      <a className="brand" href="/" aria-label="qatt — обзор">qatt<span>●</span></a>
      <div className="workspace">QA WORKSPACE</div>
      <nav className="app-nav" aria-label="Основная навигация">
        {sections.map(item => <a key={item.id} href={item.href}
          className={active === item.id ? 'nav-active' : 'nav-link'}
          aria-current={active === item.id ? 'page' : undefined}
          onClick={event => navigate(event, item.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[item.icon]}/></svg>
          {item.label}
        </a>)}
      </nav>
      {sidebarContent && <div className="sidebar-library">{sidebarContent}</div>}
      <div className="aside-bottom"><span className="dot"/> Внутреннее рабочее пространство</div>
    </aside>
    <main className={`app-main ${active === 'runs' || active === 'projects' ? 'runs-page' : ''}`}>
      <header className="app-header"><span className="breadcrumb">QA WORKSPACE / {sections.find(item => item.id === active)?.label.toLocaleUpperCase('ru-RU')}</span><span className="badge">ЛОКАЛЬНЫЙ ПИЛОТ</span></header>
      {children}
    </main>
  </div>;
}
