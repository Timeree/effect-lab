// 渲染特效联系表（每行一个特效，横向为逐帧），用于人工目检
//
//   node tools/render-sheets.mjs                      # 全部分类 → /tmp/pvfx-sheets/<分类>.png
//   node tools/render-sheets.mjs --cat explosion      # 只渲染某个分类
//   node tools/render-sheets.mjs --only light.pulse   # 只渲染某个特效（可配合 --scale / --cols 放大看细节）
//   可选：--out 目录  --size 64  --frames N  --scale 2  --cols 8  --bg '#101216'  --params '{"color":"#ff0000"}'
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodePNG } from './png.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const core = await import(pathToFileURL(path.join(root, 'src/core/index.js')).href);

const outDir = opt('out', '/tmp/pvfx-sheets');
const size = Number(opt('size', 64));
const frames = opt('frames') ? Number(opt('frames')) : undefined;
const scale = Number(opt('scale', 1));
const cols = opt('cols') ? Number(opt('cols')) : 0;
const bg = opt('bg', '#101216').replace('#', '');
const bgRGB = [parseInt(bg.slice(0, 2), 16), parseInt(bg.slice(2, 4), 16), parseInt(bg.slice(4, 6), 16)];
const only = opt('only');
const extra = opt('params') ? JSON.parse(opt('params')) : {};
fs.mkdirSync(outDir, { recursive: true });

// 只加载需要的分类目录，避免其它分类的文件影响渲染
async function loadCategory(cat) {
  const mod = await import(pathToFileURL(path.join(root, 'src/effects', cat, 'index.js')).href);
  return mod.default;
}

function renderRow(def) {
  const inst = core.createEffect(def, { size, ...(frames ? { frames } : {}), ...extra });
  const k = scale, fw = inst.w * k, fh = inst.h * k;
  const n = inst.frames;
  const c = cols || n;
  const rows = Math.ceil(n / c);
  const gap = 2;
  const W = c * (fw + gap) + gap, H = rows * (fh + gap) + gap;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { data[i * 4] = bgRGB[0]; data[i * 4 + 1] = bgRGB[1]; data[i * 4 + 2] = bgRGB[2]; data[i * 4 + 3] = 255; }
  for (let f = 0; f < n; f++) {
    const fr = inst.renderFrame(f).data;
    const ox = gap + (f % c) * (fw + gap), oy = gap + Math.floor(f / c) * (fh + gap);
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const si = (((y / k) | 0) * inst.w + ((x / k) | 0)) * 4, di = ((oy + y) * W + ox + x) * 4;
        const a = fr[si + 3] / 255;
        data[di] = fr[si] * a + data[di] * (1 - a);
        data[di + 1] = fr[si + 1] * a + data[di + 1] * (1 - a);
        data[di + 2] = fr[si + 2] * a + data[di + 2] * (1 - a);
      }
    }
  }
  return { W, H, data, meta: `${def.id}  ${inst.w}x${inst.h}  ${n} 帧` };
}

function stack(rows) {
  const W = Math.max(...rows.map((r) => r.W)), H = rows.reduce((s, r) => s + r.H, 0);
  const data = new Uint8ClampedArray(W * H * 4);
  let oy = 0;
  for (const r of rows) {
    for (let y = 0; y < r.H; y++) data.set(r.data.subarray(y * r.W * 4, (y + 1) * r.W * 4), (oy + y) * W * 4);
    oy += r.H;
  }
  return { W, H, data };
}

if (only) {
  const cat = only.split('.')[0];
  const def = (await loadCategory(cat)).find((d) => d.id === only);
  if (!def) { console.error(`分类 ${cat} 中没有特效 ${only}`); process.exit(1); }
  const r = renderRow(def);
  const file = path.join(outDir, `${only.replace('.', '_')}.png`);
  fs.writeFileSync(file, encodePNG(r.W, r.H, r.data));
  console.log(file, r.meta);
} else {
  const cats = opt('cat') ? [opt('cat')] : core.CATEGORIES.map((c) => c.id);
  for (const cat of cats) {
    const list = await loadCategory(cat);
    if (!list.length) continue;
    const rows = list.map(renderRow);
    const sheet = stack(rows);
    const file = path.join(outDir, `${cat}.png`);
    fs.writeFileSync(file, encodePNG(sheet.W, sheet.H, sheet.data));
    console.log(`${file}  ${sheet.W}x${sheet.H}`);
    rows.forEach((r, i) => console.log(`   ${String(i).padStart(2)}  ${r.meta}`));
  }
}
