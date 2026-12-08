// 打包成单文件静态页：把 CSS 与全部 ES 模块打进一个 HTML，双击即可在浏览器打开（file:// 也能跑）。
// 源码仍保持模块化，改完代码执行 `npm run build` 重新生成 effect-lab.html。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const OUT = path.join(root, 'effect-lab.html');

const { outputFiles } = await build({
  entryPoints: [path.join(root, 'src/web/app.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  legalComments: 'none',
});

const js = outputFiles[0].text;
const css = fs.readFileSync(path.join(root, 'css/lab.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const cssTag = '<link rel="stylesheet" href="css/lab.css">';
const jsTag = '<script type="module" src="src/web/app.js"></script>';
if (!html.includes(cssTag) || !html.includes(jsTag)) throw new Error('index.html 结构变了，找不到要内联的样式或脚本标签');

// 用函数式替换,避免打包代码里的 `$&`/`$1` 等被 String.replace 当特殊模式
html = html
  .replace(cssTag, () => `<style>\n${css}</style>`)
  .replace(jsTag, () => `<script>\n${js}</script>`);

if (/<script[^>]+src=|<link[^>]+href="(?!data:)/.test(html)) throw new Error('仍有外部资源引用，单文件打包不完整');

fs.writeFileSync(OUT, html);
console.log(`effect-lab.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
