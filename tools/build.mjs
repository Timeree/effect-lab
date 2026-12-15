// 构建：
//   1. dist/app.js + dist/lab.css —— 线上（GitHub Pages）只请求两个文件，首屏更快
//   2. effect-lab.html           —— 把两者内联成单文件，双击即可离线打开
//
// 源码保持模块化；改完代码执行 `npm run build` 重新生成产物。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const OUT = path.join(root, 'effect-lab.html');

fs.mkdirSync(dist, { recursive: true });

function writeAtomic(file, contents) {
  const temp = `${file}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(temp, contents);
    fs.renameSync(temp, file);
  } catch (e) {
    try { fs.unlinkSync(temp); } catch { /* 临时文件不存在或已改名 */ }
    throw e;
  }
}

const [jsBuild, cssBuild] = await Promise.all([
  build({
    entryPoints: [path.join(root, 'src/ui/app.js')],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    write: false,
    legalComments: 'none',
  }),
  build({
    entryPoints: [path.join(root, 'src/ui/theme.css')],
    bundle: true,
    minify: true,
    write: false,
    loader: { '.css': 'css' },
    legalComments: 'none',
  }),
]);

const js = jsBuild.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = cssBuild.outputFiles[0].text;

// ---------- 单文件 ----------
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cssTag = '<link rel="stylesheet" href="dist/lab.css">';
const jsTag = '<script defer src="dist/app.js"></script>';
if (!html.includes(cssTag) || !html.includes(jsTag)) {
  throw new Error('index.html 结构变了，找不到要内联的样式或脚本标签');
}
// 用函数式替换，避免打包代码里的 `$&`/`$1` 被 String.replace 当成特殊模式
html = html
  .replace(cssTag, () => `<style>\n${css}</style>`)
  .replace(jsTag, () => `<script>\n${js}</script>`);
if (/<script[^>]+src=|<link[^>]+href="(?!data:)/.test(html)) {
  throw new Error('仍有外部资源引用，单文件打包不完整');
}
// 只有单文件结构检查通过后才更新产物；逐个原子替换，避免并发访问读到截断文件。
writeAtomic(path.join(dist, 'app.js'), js);
writeAtomic(path.join(dist, 'lab.css'), css);
writeAtomic(OUT, html);

const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0) + ' KB';
console.log(`dist/lab.css      ${kb(css)}`);
console.log(`dist/app.js       ${kb(js)}`);
console.log(`effect-lab.html   ${kb(html)}`);
