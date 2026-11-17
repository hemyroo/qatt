'use client';

import { useEffect, useState } from 'react';
import AppShell from '../components/AppShell';
import { demoPlaybook } from '../../lib/demo-playbook.mjs';

type Artifact = { name: string; kind: string; url: string };
type Check = { id: string; status: string; expected: unknown; actual: string };
type Step = { id: string; intent: string; status: string; message?: string; checks: Check[] };
type Run = { id: string; name: string; status: string; createdAt: string; finishedAt?: string; message?: string; engine: string; environment: { name: string }; steps?: Step[]; artifacts?: Artifact[]; warnings?: string[] };

const labels: Record<string, string> = { queued: 'В очереди', running: 'Выполняется', passed: 'Пройдено', skipped: 'Пропущено', failed: 'Несоответствие', blocked: 'Заблокировано', inconclusive: 'Не удалось проверить', error: 'Ошибка выполнения', cancelled: 'Отменено' };
const suiteLabels: Record<string, string> = { smoke: 'Smoke', regression: 'Регрессия', negative: 'Негативная проверка' };
const terminal = (status: string) => !['queued', 'running'].includes(status);

export default function Runs() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Run | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [suiteName, setSuiteName] = useState('');
  const [suiteIds, setSuiteIds] = useState<string[]>([]);
  const [runLimit, setRunLimit] = useState(10);
  const [uniqueImages, setUniqueImages] = useState<Artifact[]>([]);
  const [variant, setVariant] = useState('buggy');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ids = (params.get('ids') ?? '').split(',').filter(id => /^[0-9a-f-]{36}$/i.test(id));
    setSuiteName(params.get('suite') ?? '');
    setSuiteIds(ids);
    setSelectedId(params.get('id') ?? ids[0] ?? '');
  }, []);

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/runs', { signal: controller.signal });
        const value = await response.json();
        if (!response.ok) throw Error(value.error);
        if (!disposed) { setRuns(value); setLoaded(true); }
        if (selectedId) {
          const resultResponse = await fetch(`/api/runs/${selectedId}`, { signal: controller.signal });
          const data = await resultResponse.json();
          if (!resultResponse.ok) throw Error(data.error);
          if (!disposed) setSelected(data);
        }
      } catch (error) {
        if (!disposed) setMessage(error instanceof Error ? error.message : 'Не удалось обновить данные');
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 1500);
    return () => { disposed = true; controller.abort(); clearInterval(timer); };
  }, [selectedId]);

  const screenshotKey = selected?.artifacts?.filter(artifact => artifact.kind === 'screenshot').map(artifact => artifact.url).join('|') ?? '';
  useEffect(() => {
    let active = true;
    async function deduplicateScreenshots() {
      const screenshots = selected?.artifacts?.filter(artifact => artifact.kind === 'screenshot') ?? [];
      const seen = new Set<string>();
      const result: Artifact[] = [];
      for (const artifact of screenshots) {
        try {
          const response = await fetch(artifact.url);
          const bytes = await response.arrayBuffer();
          const digest = await crypto.subtle.digest('SHA-256', bytes);
          const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
          if (!seen.has(hash)) { seen.add(hash); result.push(artifact); }
        } catch { result.push(artifact); }
      }
      if (active) setUniqueImages(result);
    }
    void deduplicateScreenshots();
    return () => { active = false; };
  }, [screenshotKey]);

  async function startDemo() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playbook: demoPlaybook(), variant }) });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      setSuiteName(''); setSuiteIds([]); setSelected(null); setSelectedId(value.id);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось создать запуск'); }
    finally { setBusy(false); }
  }

  async function cancel() {
    if (!selected) return;
    try {
      const response = await fetch(`/api/runs/${selected.id}/cancel`, { method: 'POST' });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      setMessage('Запрошена отмена. Worker завершит текущую операцию.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ошибка отмены'); }
  }

  const filteredRuns = suiteIds.length
    ? [...runs.filter(run => suiteIds.includes(run.id))].sort((a, b) => suiteIds.indexOf(a.id) - suiteIds.indexOf(b.id))
    : runs;
  const visibleRuns = suiteIds.length ? filteredRuns : filteredRuns.slice(0, runLimit);
  const suitePassed = visibleRuns.filter(run => run.status === 'passed').length;
  const suiteFinished = visibleRuns.filter(run => terminal(run.status)).length;
  const images = uniqueImages;

  return <AppShell active="runs">
    <div className="page-top"><div><p className="eyebrow">ПРОВЕРКА С ДОКАЗАТЕЛЬСТВАМИ</p><h1>Запуски<span>.</span></h1><p className="subtitle">Результаты проверок, шаги выполнения и материалы браузера.</p></div><a className="primary" href="/?create=1">Создать свой сценарий →</a></div>

    {suiteName && <section className="suite-summary">
      <div><p className="eyebrow">ЗАПУЩЕННЫЙ НАБОР</p><h2>{suiteLabels[suiteName] ?? suiteName}</h2><p>Завершено {suiteFinished} из {suiteIds.length || visibleRuns.length}. Успешно: {suitePassed}.</p></div>
      <a className="secondary" href="/runs">Все запуски →</a>
    </section>}

    {message && <p role="status" className="message">{message}</p>}
    {loaded && !runs.length && !selectedId && !suiteIds.length ? <section className="runs-empty">
      <div className="empty-symbol" aria-hidden="true">▶</div><h2>Запусков пока нет</h2><p>Запустите Smoke на странице обзора. Здесь появятся статус проверки, выполненные шаги и материалы браузера.</p><a className="secondary" href="/">Перейти к готовым проверкам →</a>
    </section> : <div className="runs-grid">
      <section><h3>{suiteIds.length ? 'Проверки этого набора' : 'История запусков'}</h3>
        {!visibleRuns.length && <div className="empty-card">{suiteIds.length ? 'Загружаем запуски набора…' : 'Запусков пока нет. Начните с Smoke на главной странице.'}</div>}
        {visibleRuns.map(run => <button key={run.id} className={`run-card ${run.id === selectedId ? 'active' : ''}`} aria-pressed={run.id === selectedId} onClick={() => { setSelected(null); setSelectedId(run.id); }}>
          <span className={`status status-${run.status}`}>{labels[run.status] ?? run.status}</span><strong>{run.name}</strong><span>{run.environment.name}</span><small>{new Date(run.createdAt).toLocaleString('ru-RU')} · {run.id.slice(0, 8)}</small>
        </button>)}
        {!suiteIds.length && visibleRuns.length < runs.length && <button className="secondary show-more-runs" onClick={() => setRunLimit(limit => limit + 10)}>Показать ещё 10 из {runs.length - visibleRuns.length}</button>}
      </section>

      <section className="result-panel">
        {!selected ? <p className="help">{selectedId ? 'Загрузка отчёта…' : 'Выберите запуск, чтобы увидеть его шаги и доказательства.'}</p> : <>
          <div className="result-heading"><div><span className={`status status-${selected.status}`}>{labels[selected.status] ?? selected.status}</span><h2>{selected.name}</h2></div>{!terminal(selected.status) && <button className="secondary" onClick={cancel}>Отменить</button>}</div>
          <p className="help">{selected.environment.name} · {selected.id}</p>
          {selected.status === 'queued' && <div className="notice"><span>i</span><div><strong>Проверка ожидает выполнения</strong><p>Локальная очередь обрабатывается фоновым процессом. Если статус долго не меняется, проверьте, что запущен qatt worker.</p></div></div>}
          {selected.message && <p className="result-message">{selected.message}</p>}
          <ol className="run-steps">{selected.steps?.map(step => <li key={step.id}><span className={`status status-${step.status}`}>{labels[step.status] ?? step.status}</span><strong>{step.intent}</strong>{step.message && <p>{step.message}</p>}{step.checks.map(check => <div className="check-result" key={check.id}><b>{check.id}: {labels[check.status] ?? check.status}</b><div>Ожидалось: {typeof check.expected === 'string' ? check.expected : JSON.stringify(check.expected)}</div><div>Фактически: {check.actual}</div></div>)}</li>)}</ol>
          {!!selected.artifacts?.length && <><h3>Материалы прогона</h3><div className="artifact-links">{selected.artifacts.filter(artifact => artifact.kind !== 'screenshot').map(artifact => <a href={artifact.url} key={artifact.name} target="_blank" rel="noreferrer">↓ {artifact.kind === 'bug-report' ? 'Баг-репорт Markdown' : artifact.kind === 'video' ? 'Видео' : artifact.kind === 'trace' ? 'Трассировка Playwright' : 'Логи JSON'}</a>)}</div><div className="screenshots">{images.map(artifact => <a href={artifact.url} target="_blank" rel="noreferrer" key={artifact.name}><img src={artifact.url} alt={`Состояние страницы: ${artifact.name}`} loading="lazy"/><small>{artifact.name}</small></a>)}</div></>}
          {!!selected.warnings?.length && <div className="validation"><strong>Неполные материалы</strong><ul>{selected.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
        </>}
      </section>
    </div>}
    <details className="status-guide"><summary>Как читать статус проверки</summary><div className="why-panel"><span>i</span><div><strong>Как читать статус</strong><p>«Несоответствие» — проверка нашла различие. «Не удалось проверить» — действие не завершилось, результат неизвестен. Откройте снимки и шаги, прежде чем заводить баг.</p></div></div></details>
    <details className="demo-tools"><summary>Учебная проверка самого qatt</summary><section className="launch-panel">
      <div><h2>Создание и сохранение задачи</h2><p className="help">Учебный пример для проверки qatt: создать задачу, обновить страницу и проверить, сохранилась ли она.</p><div className="badge">PLAYWRIGHT · СЦЕНАРНЫЙ ДВИЖОК · БЕЗ AI</div></div>
      <div><label>Учебное окружение<select value={variant} onChange={event => setVariant(event.target.value)}><option value="buggy">С ошибкой: задача исчезает</option><option value="fixed">Исправленная версия: задача сохраняется</option></select></label><button className="primary" onClick={startDemo} disabled={busy}>{busy ? 'Создаём запуск…' : '▶ Запустить учебную проверку'}</button><a className="demo-link" href={`/demo/${variant}/tasks`} target="_blank" rel="noreferrer">Открыть учебное приложение ↗</a></div>
    </section></details>
  </AppShell>;
}
