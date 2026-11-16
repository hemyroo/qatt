import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parseDocument } from 'yaml';
import { validatePlaybook } from './playbook.mjs';

/** Read data only; bound YAML alias expansion and never import executable modules. */
export async function loadPlaybookFile(path) {
  if (!['.yaml', '.yml', '.json'].includes(extname(path).toLowerCase())) throw Error('Нужен файл плейбука .yaml, .yml или .json');
  const source = await readFile(path, 'utf8');
  if (source.length > 100000) throw Error('Плейбук слишком большой');
  let playbook;
  if (extname(path).toLowerCase() === '.json') playbook = JSON.parse(source);
  else {
    const document = parseDocument(source, { uniqueKeys: true });
    if (document.errors.length) throw Error(document.errors.map(error => error.message).join('; '));
    playbook = document.toJS({ maxAliasCount: 100 });
  }
  const issues = validatePlaybook(playbook);
  if (issues.length) throw Error(issues.join('; '));
  if (playbook.execution.engine !== 'scripted') throw Error('qatt исполняет сценарии Playwright. Codex используется для подготовки плейбуков.');
  return playbook;
}
