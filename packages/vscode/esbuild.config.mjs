// esbuild.config.mjs — bundle TypeScript source into dist/extension.js
// Usage:
//   node esbuild.config.mjs                # one-shot build
//   node esbuild.config.mjs --watch       # rebuild on change

import { build, context } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes('--watch');
const dev = process.argv.includes('--dev');

/** @type {import('esbuild').BuildOptions} */
const opts = {
    entryPoints: [path.join(__dirname, 'src', 'extension.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node18',
    external: ['vscode'],
    outfile: path.join(__dirname, 'dist', 'extension.js'),
    sourcemap: dev,
    minify: !dev,
    logLevel: 'info',
    loader: { '.json': 'json' },
};

if (watch) {
    const ctx = await context(opts);
    await ctx.watch();
    console.log('esbuild: watching for changes…');
} else {
    await build(opts);
    console.log('esbuild: built dist/extension.js');
}