// 单文件构建的 HTML 资源引用扫描回归：node tools/test-build.mjs
import assert from 'node:assert/strict';
import { findExternalResourceAttributes } from './build.mjs';

const external = 'https://example.com/resource';

for (const [label, html] of [
  ['lowercase script / double-quoted src', `<script src="${external}"></script>`],
  ['uppercase script / single-quoted src', `<SCRIPT SRC='${external}'></SCRIPT>`],
  ['mixed-case script / unquoted src', `<ScRiPt sRc=${external}></ScRiPt>`],
  ['script src attribute without a value', '<script SRC></script>'],
  ['local script src', "<script src='dist/app.js'></script>"],
  ['data script src', "<script src='data:text/javascript,inline'></script>"],
]) {
  assert.equal(findExternalResourceAttributes(html).length, 1, `${label} must be rejected`);
}

for (const [label, html] of [
  ['double-quoted link href', `<link href="${external}">`],
  ['single-quoted link href', `<LINK HREF='${external}'>`],
  ['unquoted link href', `<link href=${external}>`],
  ['local stylesheet href', "<link href='dist/lab.css'>"],
  ['empty link href', '<link href="">'],
]) {
  assert.equal(findExternalResourceAttributes(html).length, 1, `${label} must be rejected`);
}

for (const html of [
  '<link rel="icon" href="data:,">',
  "<LINK HREF='data:image/png;base64,AA==' rel=icon>",
  '<link href=DATA:text/plain,inline>',
]) {
  assert.deepEqual(findExternalResourceAttributes(html), [], 'data: link href is allowed');
}

const completeSingleFile = `<!doctype html>
<html><head>
  <link rel="icon" href="data:,">
  <style>.inline::after { content: '<script src=https://example.com/fake.js>'; }</style>
</head><body>
  <a href="#app">local fragment</a>
  <!-- <link href="https://example.com/comment.css"> -->
  <main id="app"></main>
  <script>const example = "<script src='https://example.com/string.js'>";</script>
</body></html>`;
assert.deepEqual(findExternalResourceAttributes(completeSingleFile), [], 'inline single-file HTML must pass');

console.log('单文件构建资源引用扫描回归通过');
