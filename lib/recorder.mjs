import { mkdir, appendFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { writeJson } from './store.mjs';
import { safeUrl, scrubStructure, scrubText } from './recording-data.mjs';
import { installRecorder } from './recorder-browser.mjs';

export async function startRecorder({ url = 'https://stage.roosters-dev.ru', headless = false, viewport = headless ? { width: 1366, height: 850 } : null, outputRoot = resolve('.qatt', 'recordings'), maxEvents = 500, maxSnapshots = 100, maxDurationMs = 30 * 60 * 1000 } = {}) {
  const startUrl = new URL(url);
  if (!['http:', 'https:'].includes(startUrl.protocol) || startUrl.username || startUrl.password) throw Error('Нужен адрес сайта http:// или https:// без логина и пароля');
  const id = `roosters-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
  const outputDir = join(outputRoot, id); await mkdir(outputDir, { recursive: true });
  const binding = '__qattRecord_' + randomUUID().replaceAll('-', '');
  const report = { format: 'qatt.recording/1.0', id, status: 'recording', startedAt: new Date().toISOString(), startUrl: safeUrl(url), origin: startUrl.origin, viewportMode: viewport === null ? 'native-window' : 'fixed', privacy: { fieldValues: false, urlQuery: false, cookies: false, networkBodies: false, screenshots: 'input fields masked; controls in a separate tab' }, events: [], snapshots: [], networkOrigins: [], warnings: [] };
  let browser, context, page, controlPage, queue = Promise.resolve(), stopping = false, stopPromise, timer, shotCounter = 0;
  let resolveStopped;
  const stopped = new Promise(resolve => { resolveStopped = resolve; });
  const checkpoint = () => writeJson(join(outputDir, 'recording.json'), report);
  const enqueue = operation => { queue = queue.then(operation).catch(error => { report.warnings.push(scrubText(error.message).slice(0, 1000)); }); return queue; };
  const pages = new Map(); let pageCounter = 0;
  const pageId = p => { if (!pages.has(p)) pages.set(p, ++pageCounter); return pages.get(p); };
  function pushEvent(payload, sourcePage, frameUrl) {
    if (stopping) return;
    if (report.events.length >= maxEvents) { void stop('event-limit'); return; }
    const event = { sequence: report.events.length + 1, at: new Date().toISOString(), pageId: pageId(sourcePage), frameUrl: safeUrl(frameUrl), ...scrubStructure(payload) };
    report.events.push(event);
    enqueue(async () => { await appendFile(join(outputDir, 'events.jsonl'), JSON.stringify(event) + '\n', 'utf8'); await checkpoint(); });
    if (['click', 'navigate'].includes(payload.type)) enqueue(() => capture(sourcePage, event.sequence));
  }
  async function capture(p, eventSequence) {
    if (p.isClosed() || shotCounter >= maxSnapshots) return;
    if (!p.url().startsWith(startUrl.origin + '/') && p.url() !== startUrl.origin) return;
    const snapshotId = String(++shotCounter).padStart(4, '0');
    try {
      const state = await p.evaluate(() => window.__qattRecorderSnapshot?.());
      if (!state) return;
      const snapshot = { id: snapshotId, eventSequence, pageId: pageId(p), at: new Date().toISOString(), phase: 'observed-after-event-may-include-navigation', ...scrubStructure(state) };
      const snapshotName = `page-${snapshotId}.json`;
      const masks = p.frames().map(frame => frame.locator('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-qatt-recorder]'));
      const screenshot = `page-${snapshotId}.png`;
      try { if (new URL(p.url()).origin !== startUrl.origin) throw Error('Страница перешла на другой сайт'); await p.screenshot({ path: join(outputDir, screenshot), mask: masks, maskColor: '#c8d3ce', caret: 'initial', timeout: 5000 }); snapshot.screenshot = screenshot; }
      catch (error) { report.warnings.push(`Снимок ${snapshotId} не сохранён: ${scrubText(error.message).slice(0, 500)}`); }
      await writeJson(join(outputDir, snapshotName), snapshot);
      report.snapshots.push({ id: snapshotId, eventSequence, pageId: snapshot.pageId, url: snapshot.url, data: snapshotName, ...(snapshot.screenshot ? { screenshot: snapshot.screenshot } : {}) });
      await checkpoint();
    } catch (error) { report.warnings.push(`Страница изменилась во время снимка ${snapshotId}: ${scrubText(error.message).slice(0, 500)}`); }
  }
  function stop(reason = 'user', finalPage) {
    if (stopPromise) return stopPromise;
    stopping = true; clearTimeout(timer);
    stopPromise = (async () => {
      try {
        await queue;
        const current = finalPage && !finalPage.isClosed() ? finalPage : context?.pages().filter(p => p !== controlPage && !p.isClosed()).at(-1);
        if (current) await capture(current, report.events.at(-1)?.sequence ?? 0);
        report.status = reason === 'startup-error' ? 'error' : reason.endsWith('-limit') ? 'limited' : 'completed';
        report.stopReason = reason; report.finishedAt = new Date().toISOString();
        if (shotCounter >= maxSnapshots) report.warnings.push('Достигнут лимит снимков; действия могли записываться без дополнительных изображений.');
        await checkpoint();
        await writeFile(join(outputDir, 'README.txt'), `Запись ручного прохождения Roosters.\nОсновной файл: recording.json\nСтруктура страниц: page-*.json\nИзображения: page-*.png (поля ввода замаскированы).\nФайл events.jsonl сохраняется по ходу работы.\nЭто запись действий, а не проверенный автотест.\nСтатус: ${report.status}; причина: ${reason}.\n`, 'utf8');
        resolveStopped({ outputDir, report }); return { outputDir, report };
      } catch (error) { resolveStopped({ outputDir, report, error }); throw error; }
    })();
    return stopPromise;
  }
  await checkpoint();
  try {
    browser = await chromium.launch({ headless, args: headless ? [] : ['--start-maximized'] });
    context = await browser.newContext({ viewport, acceptDownloads: false });
    await context.exposeBinding(binding, async (source, payload) => {
      if (source.page === controlPage && payload?.type === 'stop') return stop('user').then(() => ({ saved: true }));
      if (source.page === controlPage && payload?.type === 'focus') { const target = context.pages().filter(p => p !== controlPage && !p.isClosed()).at(-1); if (target) await target.bringToFront(); return; }
      if (new URL(source.frame.url()).origin !== startUrl.origin || !payload || typeof payload !== 'object') return;
      if (!['click', 'field-change', 'scroll'].includes(payload.type) || JSON.stringify(payload).length > 50000) return;
      pushEvent(payload, source.page, source.frame.url());
    });
    await context.addInitScript(installRecorder, { origin: startUrl.origin, binding });
    // Controls live in a separate tab. No nodes, styles or overlays are added
    // to the tested site or its dialogs.
    controlPage = await context.newPage();
    await controlPage.setContent(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>qatt — запись</title><style>body{font:17px Arial,sans-serif;background:#f3f6f4;color:#163d30;margin:0;padding:50px}main{max-width:650px;margin:auto;background:white;padding:32px;border:1px solid #dce6df;border-radius:12px}h1{margin-top:0}p{line-height:1.7}button{font:600 16px Arial,sans-serif;padding:14px 20px;border-radius:7px;border:1px solid #176c53;background:white;color:#176c53;cursor:pointer;margin:8px 8px 0 0}#stop{background:#176c53;color:white}button:disabled{opacity:.6}</style></head><body><main><h1>qatt записывает прохождение</h1><p>На соседней вкладке Roosters пройдите путь до окна ввода телефона. Затем вернитесь на эту вкладку и завершите запись.</p><p>На сайт не добавляются панели или кнопки qatt.</p><button id="focus">Вернуться к Roosters</button><button id="stop">Завершить запись</button><p id="status" role="status">Запись идёт. Телефон вводить не нужно.</p></main><script>document.querySelector('#focus').onclick=()=>window[${JSON.stringify(binding)}]({type:'focus'});document.querySelector('#stop').onclick=async()=>{const button=document.querySelector('#stop');button.disabled=true;document.querySelector('#status').textContent='Сохраняю запись…';try{await window[${JSON.stringify(binding)}]({type:'stop'});document.querySelector('#status').textContent='Запись сохранена. Браузер можно закрыть.'}catch{button.disabled=false;document.querySelector('#status').textContent='Не удалось сохранить. Посмотрите сообщение в терминале.'}};</script></body></html>`);
    controlPage.on('close', () => {
      if (stopping) return;
      if (context.pages().filter(p => p !== controlPage && !p.isClosed()).length === 0) void stop('browser-closed');
      else { report.warnings.push('Вкладка управления закрыта. Запись можно завершить закрытием браузера или Ctrl+C в терминале.'); enqueue(checkpoint); }
    });
    const origins = new Map();
    context.on('request', request => {
      if (stopping) return;
      try { const url = new URL(request.url()); if (!['https:', 'http:'].includes(url.protocol)) return; const item = origins.get(url.origin) ?? { origin: url.origin, requestCount: 0, resourceTypes: [] }; item.requestCount++; if (!item.resourceTypes.includes(request.resourceType())) item.resourceTypes.push(request.resourceType()); origins.set(url.origin, item); report.networkOrigins = [...origins.values()].slice(0, 100); } catch { /* Non-network URL. */ }
    });
    context.on('page', p => {
      pageId(p);
      p.on('framenavigated', frame => { if (frame === p.mainFrame()) pushEvent({ type: 'navigate', url: safeUrl(frame.url()) }, p, frame.url()); });
      p.on('close', () => { if (!stopping && context.pages().filter(p => p !== controlPage && !p.isClosed()).length === 0) void stop('browser-closed'); });
    });
    browser.on('disconnected', () => { if (!stopping) void stop('browser-closed'); });
    timer = setTimeout(() => void stop('time-limit'), maxDurationMs);
    page = await context.newPage();
    try { const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }); report.initialResponseStatus = response?.status() ?? null; if (response && response.status() >= 400) report.warnings.push(`Стартовая страница вернула HTTP ${response.status()}`); }
    catch (error) { report.warnings.push(`Стартовая страница не загрузилась: ${scrubText(error.message).slice(0, 500)}`); await stop('startup-error'); await browser.close(); throw Object.assign(Error('Не удалось открыть сайт. Запись с причиной сохранена в ' + outputDir), { cause: error }); }
    // A successful response may itself be an HTTP error page: record it honestly.
    await checkpoint();
    await page.bringToFront();
    return { browser, context, page, controlPage, outputDir, report, stop, stopped };
  } catch (error) {
    if (!stopping) { report.warnings.push(scrubText(error.message).slice(0, 1000)); await stop('startup-error'); }
    await browser?.close().catch(() => {}); throw error;
  }
}
