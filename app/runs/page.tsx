'use client';
import { useEffect, useState } from 'react';
import { demoPlaybook } from '../../lib/demo-playbook.mjs';

type Artifact = { name: string; kind: string; url: string };
type Run = { id: string; name: string; status: string; createdAt: string; finishedAt?: string; message?: string; engine: string; environment: { name: string }; steps?: { id: string; intent: string; status: string; message?: string; checks: { id: string; status: string; expected: unknown; actual: string }[] }[]; artifacts?: Artifact[]; warnings?: string[] };
const labels: Record<string, string> = { queued: 'В очереди', running: 'Выполняется', passed: 'Пройдено', skipped: 'Пропущено', failed: 'Несоответствие', blocked: 'Заблокировано', inconclusive: 'Не удалось проверить', error: 'Ошибка выполнения', cancelled: 'Отменено' };
const terminal = (status: string) => !['queued', 'running'].includes(status);
export default function Runs() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Run | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [variant, setVariant] = useState('buggy');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSelectedId(new URLSearchParams(window.location.search).get('id') ?? ''); }, []);
  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/runs', { signal: controller.signal }); const value = await response.json();
        if (!response.ok) throw Error(value.error);
        if (!disposed) setRuns(value);
        if (selectedId) { const r = await fetch(`/api/runs/${selectedId}`, { signal: controller.signal }); const data = await r.json(); if (!r.ok) throw Error(data.error); if (!disposed) setSelected(data); }
      } catch (e) { if (!disposed) setMessage(e instanceof Error ? e.message : 'Не удалось обновить данные'); }
    }
    void refresh(); const timer = setInterval(() => void refresh(), 1500);
    return () => { disposed = true; controller.abort(); clearInterval(timer); };
  }, [selectedId]);
  async function start() {
    setBusy(true); setMessage('');
    try { const response = await fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playbook: demoPlaybook(), variant }) }); const value = await response.json(); if (!response.ok) throw Error(value.error); setSelected(null); setSelectedId(value.id); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось создать запуск'); } finally { setBusy(false); }
  }
  async function cancel() {
    if (!selected) return;
    try { const response = await fetch(`/api/runs/${selected.id}/cancel`, { method: 'POST' }); const value = await response.json(); if (!response.ok) throw Error(value.error); setMessage('Запрошена отмена. Worker завершит текущую операцию.'); } catch (e) { setMessage(e instanceof Error ? e.message : 'Ошибка отмены'); }
  }
  const images = selected?.artifacts?.filter(a => a.kind === 'screenshot') ?? [];
  return <main className="runs-page"><header><a className="brand" href="/">qatt<span>●</span></a><a href="/">← Конструктор плейбуков</a></header><div className="page-top"><div><p className="eyebrow">ПРОВЕРКА С ДОКАЗАТЕЛЬСТВАМИ</p><h1>Запуски<span>.</span></h1><p className="subtitle">История проверок ваших проектов и материалы каждого прогона.</p></div></div><div className="editor-launch"><a className="primary" href="/">Создать или открыть плейбук →</a><a className="secondary" href="/projects">Проекты и окружения</a></div><details className="demo-tools"><summary>Учебная проверка самого qatt</summary><section className="launch-panel"><div><h2>Создание и сохранение задачи</h2><p className="help">Открыть → ввести название → создать → обновить страницу → проверить сохранение.</p><div className="badge">PLAYWRIGHT · СЦЕНАРНЫЙ ДВИЖОК · БЕЗ AI</div></div><div><label>Учебное окружение<select value={variant} onChange={e => setVariant(e.target.value)}><option value="buggy">С ошибкой: задача исчезает</option><option value="fixed">Исправленное: задача сохраняется</option></select></label><button className="primary" onClick={start} disabled={busy}>{busy ? 'Создаём запуск…' : '▶ Запустить проверку'}</button><a className="demo-link" href={`/demo/${variant}/tasks`} target="_blank" rel="noreferrer">Открыть учебное приложение ↗</a></div></section></details><p className="help">Запуски обрабатываются отдельным worker: <code>npm.cmd run worker</code>. История и материалы сохраняются на диске.</p>{message && <p role="status" className="message">{message}</p>}<div className="runs-grid"><section><h3>История запусков</h3>{!runs.length && <div className="empty-card">Запусков пока нет. Выберите окружение и начните проверку.</div>}{runs.map(run => <button key={run.id} className={`run-card ${run.id === selectedId ? 'active' : ''}`} onClick={() => { setSelected(null); setSelectedId(run.id); }}><span className={`status status-${run.status}`}>{labels[run.status] ?? run.status}</span><strong>{run.name}</strong><span>{run.environment.name}</span><small>{new Date(run.createdAt).toLocaleString('ru-RU')} · {run.id.slice(0, 8)}</small></button>)}</section><section className="result-panel">{!selected ? <p className="help">{selectedId ? 'Загрузка отчёта…' : 'Выберите запуск, чтобы увидеть шаги и доказательства.'}</p> : <><div className="result-heading"><div><span className={`status status-${selected.status}`}>{labels[selected.status]}</span><h2>{selected.name}</h2></div>{!terminal(selected.status) && <button className="secondary" onClick={cancel}>Отменить</button>}</div><p className="help">{selected.environment.name} · {selected.id}</p>{selected.status === 'queued' && <div className="notice">Ожидание worker. Если статус не меняется, запустите npm.cmd run worker в другом терминале.</div>}{selected.message && <p className="result-message">{selected.message}</p>}<ol className="run-steps">{selected.steps?.map(step => <li key={step.id}><span className={`status status-${step.status}`}>{labels[step.status]}</span><strong>{step.intent}</strong>{step.message && <p>{step.message}</p>}{step.checks.map(c => <div className="check-result" key={c.id}><b>{c.id}: {labels[c.status]}</b><div>Ожидалось: {typeof c.expected === 'string' ? c.expected : JSON.stringify(c.expected)}</div><div>Фактически: {c.actual}</div></div>)}</li>)}</ol>{!!selected.artifacts?.length && <><h3>Материалы прогона</h3><div className="artifact-links">{selected.artifacts.filter(a => a.kind !== 'screenshot').map(a => <a href={a.url} key={a.name} target="_blank" rel="noreferrer">↓ {a.kind === 'bug-report' ? 'Баг-репорт Markdown' : a.kind === 'video' ? 'Видео' : a.kind === 'trace' ? 'Трассировка Playwright' : 'Логи JSON'}</a>)}</div><div className="screenshots">{images.map(a => <a href={a.url} target="_blank" rel="noreferrer" key={a.name}><img src={a.url} alt={`Состояние страницы: ${a.name}`} loading="lazy"/><small>{a.name}</small></a>)}</div></>}{!!selected.warnings?.length && <div className="validation"><strong>Неполные материалы</strong><ul>{selected.warnings.map((w,i) => <li key={i}>{w}</li>)}</ul></div>}</>}</section></div></main>;
}
