'use client';
import { use, useEffect, useState } from 'react';
export default function Tasks({ params }: { params: Promise<{ variant: string }> }) {
  const { variant } = use(params);
  const [tasks, setTasks] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const storageKey = `qatt.demo.${variant}`;
  useEffect(() => { if (variant === 'fixed') { try { const raw = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]'); if (Array.isArray(raw) && raw.every(t => typeof t === 'string')) setTasks(raw); } catch { setError('Не удалось загрузить задачи'); } } setReady(true); }, [variant, storageKey]);
  if (!['fixed', 'buggy'].includes(variant)) return <main><h1>Неизвестное учебное окружение</h1></main>;
  function submit(e: React.FormEvent) {
    e.preventDefault(); if (!title.trim() || !ready) return;
    const next = [...tasks, title.trim()];
    if (variant === 'fixed') { try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { setError('Не удалось сохранить задачу'); return; } }
    setTasks(next); setTitle('');
  }
  return <main className="demo-page"><div className="eyebrow">QATT / УЧЕБНОЕ ПРИЛОЖЕНИЕ</div><h1>Задачи</h1><p className="subtitle">Окружение: {variant === 'fixed' ? 'исправленная версия' : 'версия с ошибкой сохранения'}</p><form onSubmit={submit}><label htmlFor="task-title">Название задачи</label><input id="task-title" value={title} onChange={e => setTitle(e.target.value)} required autoComplete="off"/><button className="primary" disabled={!ready}>Создать задачу</button></form>{error && <p role="alert">{error}</p>}<ul className="task-list" aria-label="Список задач">{tasks.map((task, i) => <li key={i} aria-label={task}>{task}</li>)}</ul>{tasks.length === 0 && <p className="help">Пока нет задач. Создайте первую.</p>}<a href="/runs">← Вернуться к запускам</a></main>;
}
