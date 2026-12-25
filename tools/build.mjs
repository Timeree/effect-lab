// 构建：
//   1. dist/app.js + dist/lab.css —— 线上（GitHub Pages）只请求两个文件，首屏更快
//   2. effect-lab.html           —— 把两者内联成单文件，双击即可离线打开
//
// 源码保持模块化；改完代码执行 `npm run build` 重新生成产物。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAW_TEXT_ELEMENTS = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript']);

function isHtmlSpace(char) {
  return char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f';
}

function skipMarkup(html, index) {
  let quote = '';
  for (let i = index; i < html.length; i++) {
    const char = html[i];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return i + 1;
    }
  }
  return html.length;
}

function parseStartTag(html, index) {
  let cursor = index;
  while (cursor < html.length && !isHtmlSpace(html[cursor]) && html[cursor] !== '/' && html[cursor] !== '>') cursor++;
  const name = html.slice(index, cursor).toLowerCase();
  const attributes = new Map();

  while (cursor < html.length) {
    while (isHtmlSpace(html[cursor])) cursor++;
    if (html[cursor] === '>') return { name, attributes, next: cursor + 1 };
    if (html[cursor] === '/') { cursor++; continue; }
    if (cursor >= html.length) break;

    const attrStart = cursor;
    while (cursor < html.length && !isHtmlSpace(html[cursor]) && html[cursor] !== '=' && html[cursor] !== '/' && html[cursor] !== '>') cursor++;
    if (cursor === attrStart) { cursor++; continue; }
    const attrName = html.slice(attrStart, cursor).toLowerCase();
    while (isHtmlSpace(html[cursor])) cursor++;

    let value = '';
    if (html[cursor] === '=') {
      cursor++;
      while (isHtmlSpace(html[cursor])) cursor++;
      if (html[cursor] === '"' || html[cursor] === "'") {
        const quote = html[cursor++];
        const valueStart = cursor;
        while (cursor < html.length && html[cursor] !== quote) cursor++;
        value = html.slice(valueStart, cursor);
        if (html[cursor] === quote) cursor++;
      } else {
        const valueStart = cursor;
        while (cursor < html.length && !isHtmlSpace(html[cursor]) && html[cursor] !== '>') cursor++;
        value = html.slice(valueStart, cursor);
      }
    }
    if (!attributes.has(attrName)) attributes.set(attrName, value);
  }

  return { name, attributes, next: html.length };
}

function findRawTextEnd(html, tagName, index) {
  for (let cursor = index; cursor < html.length;) {
    const start = html.indexOf('<', cursor);
    if (start === -1) return html.length;
    const nameStart = start + 2;
    const boundary = html[nameStart + tagName.length];
    if (html[start + 1] === '/' &&
        html.slice(nameStart, nameStart + tagName.length).toLowerCase() === tagName &&
        (isHtmlSpace(boundary) || boundary === '/' || boundary === '>')) {
      return skipMarkup(html, nameStart + tagName.length);
    }
    cursor = start + 1;
  }
  return html.length;
}

/** Find script[src] and non-data link[href] attributes in HTML start tags. */
export function findExternalResourceAttributes(html) {
  const found = [];
  for (let cursor = 0; cursor < html.length;) {
    const start = html.indexOf('<', cursor);
    if (start === -1) break;
    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4);
      cursor = end === -1 ? html.length : end + 3;
      continue;
    }
    const first = html[start + 1];
    if (first === '!' || first === '?' || first === '/') {
      cursor = skipMarkup(html, start + 2);
      continue;
    }
    if (!first || !/[a-z]/i.test(first)) {
      cursor = start + 1;
      continue;
    }

    const tag = parseStartTag(html, start + 1);
    const hasScriptSrc = tag.name === 'script' && tag.attributes.has('src');
    const linkHref = tag.name === 'link' ? tag.attributes.get('href') : undefined;
    if (hasScriptSrc) found.push({ tag: 'script', attribute: 'src', value: tag.attributes.get('src') });
    if (linkHref !== undefined && !/^data:/i.test(linkHref.trimStart())) {
      found.push({ tag: 'link', attribute: 'href', value: linkHref });
    }

    cursor = RAW_TEXT_ELEMENTS.has(tag.name) ? findRawTextEnd(html, tag.name, tag.next) : tag.next;
  }
  return found;
}

async function buildProject() {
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
      entryPoints: [path.join(root, 'src/ui/entry.js')],
      bundle: true,
      format: 'iife',
      // 为整个自包含脚本保留一个函数引用。后台线程直接复用此版本，不二次请求 app.js。
      banner: { js: '(function effectLabBundle() {' },
      footer: { js: '})();' },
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
  if (findExternalResourceAttributes(html).length) {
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
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildProject();
}
