import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { build } from 'esbuild';

// Resolve through Node so native bundler directory enumeration is unnecessary
// in restricted Windows workspaces. All sources still come from installed packages.
export async function buildPreview(output) {
  const result = await build({
    absWorkingDir: process.cwd(), tsconfigRaw: { compilerOptions: { jsx: 'react-jsx' } },
    entryPoints: [join(process.cwd(), 'scripts', 'preview-entry.jsx')], outdir: output,
    write: false, bundle: true, jsx: 'automatic', platform: 'browser',
    define: { 'process.env.NODE_ENV': '"development"' }, sourcemap: true,
    plugins: [{ name: 'workspace-files', setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => {
        if (args.path === 'yaml') return { path: join(process.cwd(), 'node_modules', 'yaml', 'browser', 'index.js'), namespace: 'workspace' };
        const base = args.importer ? dirname(args.importer) : process.cwd();
        let path;
        if (isAbsolute(args.path) || args.path.startsWith('.')) {
          const candidate = resolve(base, args.path);
          path = [candidate, ...['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json', '.css'].map(ext => candidate + ext)].find(p => existsSync(p));
          if (!path) throw Error(`Не найден модуль ${candidate}`);
        } else path = createRequire(join(base, '__resolve.cjs')).resolve(args.path);
        return { path, namespace: 'workspace' };
      });
      builder.onLoad({ filter: /.*/, namespace: 'workspace' }, async args => {
        const extension = extname(args.path).slice(1);
        const loader = { tsx: 'tsx', ts: 'ts', jsx: 'jsx', json: 'json', css: 'css' }[extension] || 'js';
        return { contents: await readFile(args.path, 'utf8'), loader };
      });
    } }],
  });
  await mkdir(output, { recursive: true });
  for (const file of result.outputFiles) await writeFile(file.path, file.contents);
}
