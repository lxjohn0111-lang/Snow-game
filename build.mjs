// Build script: bundles the game with esbuild and copies static files into dist/
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const watch = process.argv.includes('--watch');
// --artifact: a preview build for embedded pages (no CrazyGames SDK script, no online rooms)
const artifact = process.argv.includes('--artifact');
const out = artifact ? 'artifact' : 'dist';
fs.mkdirSync(out + '/fonts', { recursive: true });

function copyStatic() {
  let html = fs.readFileSync('src/index.html', 'utf8');
  if (artifact) {
    html = html.replace(/<script src="https:\/\/sdk\.crazygames\.com[^>]*><\/script>\n?/, '')
      .replace('</title>', '</title>\n<meta name="claude:search" content="A first-person snow survival escape game in the browser. You play a cartoon crook buried in a snowed-in village: dig tunnels through the snow, search houses for supplies, warm up at campfires, free your AI crewmates and repair a radio to call a rescue helicopter. Chunky low-poly indie 3D look with a warm campfire glow, similar to co-op survival and digging games.">');
  }
  fs.writeFileSync(out + '/index.html', html);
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
  define: { 'process.env.NODE_ENV': '"production"', __ARTIFACT__: artifact ? 'true' : 'false' },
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
