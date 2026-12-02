export {};

/**
 * Production build using Bun's bundler.
 * Rollup's native binary is blocked by the Application Control policy on some Windows
 * machines, so the production bundle is produced by Bun instead of `vite build`.
 */
import { rm } from 'node:fs/promises';

await rm('./dist', { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: ['./index.html'],
  outdir: './dist',
  minify: true,
  target: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  console.error('Build gagal.');
  process.exit(1);
}

for (const output of result.outputs) {
  console.log(`  ${output.path.replace(process.cwd(), '.')}  ${(output.size / 1024).toFixed(1)} kB`);
}
console.log('Build selesai → dist/');
