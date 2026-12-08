// Build script: bundles the game with esbuild and copies static files into dist/
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const watch = process.argv.includes('--watch');
const out = 'dist';
fs.mkdirSync(out + '/fonts', { recursive: true });

function copyStatic() {
  fs.copyFileSync('src/index.html', out + '/index.html');
  fs.copyFileSync('src/style.css', out + '/style.css');
  const fontDir = 'node_modules/@fontsource/lilita-one/files';
  for (const f of fs.readdirSync(fontDir)) {
    if (f.includes('latin-400-normal') && !f.includes('ext')) fs.copyFileSync(path.join(fontDir, f), path.join(out, 'fonts', f));
  }
}

const opts = {
  entryPoints: [process.env.ENTRY || 'src/main.js'],
  bundle: true,
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  target: ['es2020'],
  format: 'iife',
  outfile: out + '/game.js',
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
};

copyStatic();
if (watch) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  console.log('watching...');
} else {
  await esbuild.build(opts);
  const size = fs.statSync(out + '/game.js').size;
  console.log('game.js', (size / 1024).toFixed(0) + ' KB');
}
