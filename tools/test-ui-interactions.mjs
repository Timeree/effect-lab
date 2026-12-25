import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { build } from 'esbuild';

fs.mkdirSync('/tmp/opencode', { recursive:true });
const temp = fs.mkdtempSync(path.join('/tmp/opencode', 'effectlab-ui-'));
let chromePort = 0;
const chromeProfile = path.join(temp, 'profile');
const server = http.createServer();
let browser, ws, browserClosed;
let sequence = 0;
const pending = new Map();
const exceptions = [];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browserStderrLimit = 16 * 1024;
let browserStderr = '';
let browserSpawnError, browserExit;
const exporterStub = `
  // Like canvas.toBlob, encoding can finish after cancellation. Release it explicitly.
  const jobs = [];
  const test = window.__exportTest = {
    downloads:0,
    get pending() { return jobs.length; },
    finish(n = jobs.length) {
      return jobs.splice(0, n).map(({ signal, resolve }) => {
        resolve();
        return signal?.aborted;
      });
    },
  };
  async function encode(signal) {
    await new Promise(resolve => jobs.push({ signal, resolve }));
    if (signal?.aborted) throw new DOMException('cancelled', 'AbortError');
    test.downloads++;
  }
  export async function exportSheet(inst, { signal, onProgress } = {}) {
    test.sheet = inst;
    onProgress?.(1, inst.total);
    await encode(signal);
    return { name:'test.png', w:inst.w, h:inst.h, bytes:1 };
  }
  export async function exportBatch(items, onProgress, { signal } = {}) {
    for (let i=0; i<items.length; i++) {
      onProgress?.(i + 1, items.length, items[i].def.name);
      await encode(signal);
    }
  }
  export async function exportFrame(inst, frame, { signal } = {}) {
    await encode(signal);
    return { name:inst.def.id + '-' + frame + '.png', w:inst.w, h:inst.h, bytes:1 };
  }
  export function exportJSON(inst) { test.live = inst; return { name:'test.json' }; }
`;

const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

try {
  const [js, css, source] = await Promise.all([
    build({
      entryPoints: ['src/ui/app.js'], bundle: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none',
      plugins: [{
        name: 'ui-export-test-double',
        setup(build) {
          build.onResolve({ filter: /exporter\.js$/ }, () => ({ path:'exporter-test-double', namespace:'ui-export-test' }));
          build.onLoad({ filter: /.*/, namespace:'ui-export-test' }, () => ({ contents:exporterStub, loader:'js' }));
        },
      }],
    }),
    build({ entryPoints: ['src/ui/theme.css'], bundle: true, write: false, loader: { '.css': 'css' }, legalComments: 'none' }),
    fs.promises.readFile('index.html', 'utf8'),
  ]);
  const script = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = source
    .replace('<link rel="stylesheet" href="dist/lab.css">', () => `<style>${css.outputFiles[0].text}</style>`)
    .replace('<script defer src="dist/app.js"></script>', () => `<script>${script}</script>`);
  server.on('request', async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    const filename = path.resolve(process.cwd(), `.${pathname}`);
    if (!filename.startsWith(`${process.cwd()}${path.sep}`)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const data = await fs.promises.readFile(filename);
      const type = filename.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'content-type': type });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/?debug=1`;

  browser = spawn(process.env.CHROMIUM || 'chromium', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', `--user-data-dir=${chromeProfile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.setEncoding('utf8');
  browser.stderr.on('data', (chunk) => {
    browserStderr = (browserStderr + chunk).slice(-browserStderrLimit);
  });
  browser.once('error', (error) => { browserSpawnError = error; });
  browser.once('exit', (code, signal) => { browserExit = { code, signal }; });
  browserClosed = new Promise((resolve) => {
    browser.once('close', (code, signal) => {
      browserExit ??= { code, signal };
      resolve();
    });
  });
  const browserHasStopped = () => browserSpawnError || browserExit || browser.exitCode !== null || browser.signalCode !== null;
  const browserStatus = () => {
    if (browserSpawnError) return `spawn error: ${browserSpawnError.message}`;
    const exit = browserExit || (browser.exitCode !== null || browser.signalCode !== null
      ? { code: browser.exitCode, signal: browser.signalCode }
      : null);
    return exit ? `exit code=${exit.code ?? 'unknown'}, signal=${exit.signal ?? 'none'}` : `running (pid=${browser.pid ?? 'unknown'})`;
  };
  const browserStartupError = (reason, lastProbeError) => [
    `Chromium ${reason}`,
    `Child exit status: ${browserStatus()}`,
    `stderr tail (up to ${browserStderrLimit} characters):\n${browserStderr.trimEnd() || '(empty)'}`,
    ...(lastProbeError ? [`Last DevTools probe error: ${lastProbeError.message || String(lastProbeError)}`] : []),
  ].join('\n');
  let page;
  const browserStartupTimeout = 20_000;
  const browserStartupDeadline = Date.now() + browserStartupTimeout;
  let lastProbeError;
  while (!page && Date.now() < browserStartupDeadline) {
    if (browserHasStopped()) {
      await browserClosed;
      throw new Error(browserStartupError('exited before the DevTools endpoint became available', lastProbeError));
    }
    try {
      const activePort = await fs.promises.readFile(path.join(chromeProfile, 'DevToolsActivePort'), 'utf8');
      chromePort = Number(activePort.split(/\r?\n/, 1)[0]);
      assert.ok(Number.isInteger(chromePort) && chromePort > 0 && chromePort <= 65535, 'Chromium DevToolsActivePort contains an invalid port');
      const response = await fetch(`http://127.0.0.1:${chromePort}/json/list`, {
        signal: AbortSignal.timeout(Math.max(1, Math.min(1000, browserStartupDeadline - Date.now()))),
      });
      assert.ok(response.ok, `Chromium /json/list returned HTTP ${response.status}`);
      const tabs = await response.json();
      page = tabs.find((tab) => tab.type === 'page');
    } catch (error) {
      lastProbeError = error;
    }
    if (!page && browserHasStopped()) {
      await browserClosed;
      throw new Error(browserStartupError('exited before the DevTools endpoint became available', lastProbeError));
    }
    if (!page) await pause(Math.min(100, Math.max(0, browserStartupDeadline - Date.now())));
  }
  if (!page) {
    if (browserHasStopped()) await browserClosed;
    throw new Error(browserStartupError(`DevTools endpoint did not start within ${browserStartupTimeout}ms`, lastProbeError));
  }

  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  };
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  await send('Runtime.enable');
  await send('Page.enable');
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const clickAt = async (selector) => {
    const rect = await evaluate(`(() => { const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x:r.x+r.width/2, y:r.y+r.height/2 }; })()`);
    await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:rect.x, y:rect.y });
    await send('Input.dispatchMouseEvent', { type:'mousePressed', x:rect.x, y:rect.y, button:'left', clickCount:1 });
    await send('Input.dispatchMouseEvent', { type:'mouseReleased', x:rect.x, y:rect.y, button:'left', clickCount:1 });
  };
  const SHIFT = 8, CTRL = 2;
  const pressKey = async (key, modifiers = 0) => {
    const code = key === ' ' ? 'Space' : key === '/' ? 'Slash' : key.length === 1 ? 'Key' + key.toUpperCase() : key;
    const keyCode = { Backspace:8, Tab:9, Enter:13, Escape:27, Space:32, ArrowLeft:37, ArrowRight:39, Slash:191 }[code]
      ?? key.toUpperCase().charCodeAt(0);
    const params = { key, code, windowsVirtualKeyCode:keyCode, nativeVirtualKeyCode:keyCode, modifiers };
    const text = key === 'Enter' ? '\r' : key.length === 1 && !modifiers ? key : '';
    await send('Input.dispatchKeyEvent', { type:'keyDown', ...params, text, unmodifiedText:text });
    await send('Input.dispatchKeyEvent', { type:'keyUp', ...params });
  };
  await send('Emulation.setDeviceMetricsOverride', { width:1280, height:900, deviceScaleFactor:1, mobile:false });
  await send('Page.navigate', { url });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    ready = await evaluate('Boolean(window.__fxList && __fxList.rows.length)');
    if (ready) break;
    await pause(50);
  }
  assert.ok(ready, `application did not initialize: ${JSON.stringify(exceptions)}`);

  await clickAt('#list .card');
  assert.equal(await evaluate(`!document.querySelector('#modal').classList.contains('hidden')`), true, 'a real card click opens the effect dialog');
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-close', 'shortcuts start with the default dialog focus');
  await evaluate(`(() => {
    const scrub = document.querySelector('#scrub');
    scrub.value = 0;
    scrub.dispatchEvent(new Event('input'));
  })()`);
  const detailState = () => evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve([
    document.querySelector('#btn-fav').ariaPressed, document.querySelector('#bg-switch .on').dataset.bg,
    document.querySelector('#scrub').valueAsNumber
  ])))`);
  await pressKey('f');
  await pressKey('b');
  await pressKey('ArrowRight');
  assert.deepEqual(await detailState(), ['true', 'dark', 1], 'F, B and frame stepping work from the close button');
  await evaluate(`document.querySelector('#fold-adv > summary').focus()`);
  await pressKey('f');
  await pressKey('ArrowLeft');
  assert.deepEqual(await detailState(), ['false', 'dark', 0], 'summary focus keeps non-conflicting shortcuts');
  const frameCount = await evaluate(`(() => {
    const slider = document.querySelector('#quick-params [aria-label="帧数"]');
    slider.focus();
    return slider.valueAsNumber;
  })()`);
  await pressKey('ArrowLeft');
  assert.equal(await evaluate(`document.activeElement.valueAsNumber`), frameCount - 1, 'a focused range owns the arrow keys');

  // A real Space key must activate focused native buttons rather than the player shortcut.
  await evaluate(`document.querySelector('#btn-view').focus()`);
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-view', 'view button receives real focus');
  const playBeforeSpace = await evaluate(`document.querySelector('#btn-play').getAttribute('aria-label')`);
  await pressKey(' ');
  assert.equal(await evaluate(`!document.querySelector('#view-menu').classList.contains('hidden')`), true, 'Space activates the focused view button');
  assert.equal(await evaluate(`document.querySelector('#btn-play').getAttribute('aria-label')`), playBeforeSpace, 'Space does not also invoke the player shortcut');

  assert.deepEqual(await evaluate(`(() => {
    document.querySelector('#bg-switch [data-bg="light"]').click();
    document.querySelector('#blend-switch [data-blend="add"]').click();
    return [
      ...[...document.querySelectorAll('#bg-switch button')].map(b => b.getAttribute('aria-pressed')),
      ...[...document.querySelectorAll('#blend-switch button')].map(b => b.getAttribute('aria-pressed')),
    ];
  })()`), ['false', 'false', 'false', 'true', 'false', 'true'], 'background and blend pressed states track selection');
  await evaluate(`document.querySelector('#blend-switch [data-blend="add"]').focus()`);
  await pressKey('Escape');
  assert.deepEqual(await evaluate(`[
    document.querySelector('#modal').classList.contains('hidden'), document.querySelector('#view-menu').classList.contains('hidden'),
    document.querySelector('#btn-view').ariaExpanded, document.activeElement.id
  ]`), [false, true, 'false', 'btn-view'], 'Escape dismisses only the view menu and returns focus to its trigger');
  await pressKey('Escape');
  assert.equal(await evaluate(`document.querySelector('#modal').classList.contains('hidden')`), true, 'next Escape closes the dialog');
  assert.deepEqual(await evaluate(`(() => {
    const $ = q => document.querySelector(q);
    const card = $('#list .card'), initial = card.querySelector('.card-details');
    const count = card.querySelector('.card-frames').textContent;
    card.click();
    const slider = $('#adv-params input[aria-label="导出放大"]');
    slider.value = '2'; slider.dispatchEvent(new Event('input'));
    $('#btn-close').click();
    const unchanged = initial.isConnected;
    card.click();
    const color = $('#fx-params input[type="color"]');
    color.value = '#ffaa33'; color.dispatchEvent(new Event('input'));
    $('#btn-close').click();
    const sample = card.querySelector('.card-palette span').style.backgroundColor;
    card.click();
    const edits = [...document.querySelectorAll('#modal .ctl.modified')].length;
    $('#fx-params .modified .ctl-label').click();
    const remaining = [...document.querySelectorAll('#modal .ctl.modified')].length;
    const settings = __fxList.getParams(card.dataset.id);
    $('#btn-reset').click(); $('#btn-close').click();
    return [count, unchanged, sample, edits, remaining, settings.scale, settings.frames, initial.isConnected];
  })()`), [(frameCount - 1) + ' 帧', true, 'rgb(255, 170, 51)', 3, 2, 2, frameCount - 1, false],
  'cards reflect color/frame edits; export-only changes keep the card and modified parameters reset individually');

  const searches = await evaluate(`(async () => {
    const search = document.querySelector('#search'), filter = document.querySelector('#filter-playback');
    const results = {};
    for (const action of ['clear', 'escape', 'filter']) {
      search.focus();
      search.value = 'shield.hex';
      search.dispatchEvent(new Event('input', { bubbles:true }));
      if (action === 'clear') document.querySelector('#search-clear').click();
      if (action === 'escape') search.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true }));
      if (action === 'filter') { filter.value = 'loop'; filter.dispatchEvent(new Event('change')); }
      const first = document.querySelector('#list .card');
      await new Promise(resolve => setTimeout(resolve, 140)); // past the search debounce
      results[action] = [search.value, first?.isConnected];
    }
    filter.focus();
    return results;
  })()`);
  await pressKey('Escape');
  searches.outsideEscape = await evaluate(`document.querySelector('#search').value`);
  assert.deepEqual(searches, { clear:['', true], escape:['', true], filter:['shield.hex', true], outsideEscape:'shield.hex' },
    'immediate list updates retire the pending rebuild; Escape outside search preserves its text');
  await evaluate(`document.querySelector('#btn-clear-filters').click()`);

  // Favorites is always reachable, including when no effects have been starred.
  await evaluate(`document.querySelector('#cat-bar [data-cat="fav"]').focus()`);
  await pressKey(' ');
  assert.deepEqual(await evaluate(`[
    document.activeElement.dataset.cat, document.querySelectorAll('#list .card').length,
    document.querySelector('#empty-actions').classList.contains('hidden')
  ]`), ['fav', 0, false], 'empty favorites keeps focus and offers a way back');
  await pressKey('r');
  assert.deepEqual(await evaluate(`(() => {
    const batch = document.querySelector('#btn-export-all');
    batch.click();
    return [batch.disabled, document.querySelector('#batch-count').textContent, __exportTest.pending];
  })()`), [true, '0 项', 0], 'opening a random preview from empty favorites cannot export an empty batch');
  await pressKey('Escape');
  assert.deepEqual(await evaluate(`(() => {
    const click = selector => document.querySelector(selector).click();
    click('#btn-clear-filters');
    click('#list .card-fav');
    click('#cat-bar [data-cat="fav"]');
    const saved = document.querySelectorAll('#list .card').length;
    click('#list .card-fav');
    return [saved, document.querySelector('#cat-bar .on').dataset.cat,
      document.querySelectorAll('#list .card').length, document.querySelector('#btn-export-all').disabled];
  })()`), [1, 'fav', 0, true], 'removing the last favorite must not silently expand batch export to the entire library');

  const categoryId = await evaluate(`(() => {
    const search = document.querySelector('#search');
    search.value = 'shield.hex';
    search.dispatchEvent(new Event('input'));
    const button = document.querySelector('#cat-bar [data-cat="light"]');
    button.focus();
    return button.dataset.cat;
  })()`);
  await pressKey(' ');
  assert.equal(await evaluate(`document.activeElement?.dataset.cat`), categoryId, 'Space activation restores focus after rebuilding categories');
  assert.equal(await evaluate(`(() => {
    const cards = [...document.querySelectorAll('#list .card')];
    return !document.querySelector('#search').value && cards.length > 0 && cards.every(c => c.dataset.id.startsWith('light.'))
      && !document.querySelector('#btn-export-all').disabled && document.querySelector('#batch-count').textContent === cards.length + ' 项';
  })()`), true, 'an explicit category replaces global search and updates the batch count');

  // Modified shortcuts and events already claimed by another handler stay untouched.
  const motionBefore = await evaluate(`document.querySelector('#btn-motion').getAttribute('aria-pressed')`);
  await evaluate(`document.querySelector('#btn-motion').focus()`);
  await pressKey('m', CTRL);
  assert.equal(await evaluate(`document.querySelector('#btn-motion').getAttribute('aria-pressed')`), motionBefore, 'Ctrl+M does not toggle list motion');
  await evaluate(`document.body.addEventListener('keydown', e => { if (e.key === 'r') e.preventDefault(); }, { capture:true, once:true });`);
  await pressKey('r');
  assert.equal(await evaluate(`document.querySelector('#modal').classList.contains('hidden')`), true, 'defaultPrevented shortcut is not handled again');
  await pressKey('M', SHIFT);
  assert.equal(await evaluate(`document.querySelector('#btn-motion').ariaPressed`), motionBefore, 'Shift+M is left alone');
  await pressKey('m');
  assert.notEqual(await evaluate(`document.querySelector('#btn-motion').ariaPressed`), motionBefore, 'M works on a focused list button');
  await pressKey('Enter');
  assert.equal(await evaluate(`document.querySelector('#btn-motion').ariaPressed`), motionBefore, 'Enter still activates that button natively');
  await pressKey('r');
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-close', 'R opens a preview from a list button');
  await pressKey('Escape');
  await pressKey('/');
  assert.equal(await evaluate(`document.activeElement.id`), 'search', '/ focuses search after focus returns to the button');
  await pressKey('r');
  assert.equal(await evaluate(`document.querySelector('#search').value`), 'r', 'letters remain text inside search');
  await pressKey('Escape');

  await evaluate(`__fxList.onOpen('exp.116')`);
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate(`Boolean(__fxSheet.inst && __fxSheet.done === __fxSheet.inst.total)`)) break;
    await pause(25);
  }
  assert.equal(await evaluate(`document.querySelector('#sheet').getAttribute('aria-disabled')`), 'false', 'completed sheet is keyboard-operable');
  await clickAt('#sheet-ruler span:nth-child(4)');
  assert.deepEqual(await evaluate(`new Promise(resolve => requestAnimationFrame(() => resolve([
    __fxSheet.frame, document.querySelector('#sheet-ruler .current')?.textContent,
    document.querySelector('#btn-play').ariaLabel
  ])))`), [3, '04', '播放'], 'clicking a frame number pauses and seeks to the corresponding cell');

  // The focus trap must use actual tabbability, not just layout boxes: closed
  // details descendants can retain client rects while refusing focus in Chromium.
  const closedDetailsProbe = await evaluate(`(() => {
    const modal = document.querySelector('#modal');
    const more = document.querySelector('#fold-more');
    const advanced = document.querySelector('#fold-adv');
    more.open = false;
    advanced.open = false;
    const rawLast = [...modal.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href], [contenteditable="true"], [tabindex]:not([tabindex="-1"])')]
      .filter(node => node.getClientRects().length).at(-1);
    return {
      rawLast:rawLast?.outerHTML,
      rawLastHasRect:Boolean(rawLast?.getClientRects().length),
      rawLastClosedDetails:rawLast?.closest('details:not([open])')?.id || null,
    };
  })()`);
  await evaluate(`document.querySelector('#btn-fav').focus()`);
  await pressKey('Tab', SHIFT);
  const firstShiftTab = await evaluate(`({ active:document.activeElement.outerHTML, expected:document.querySelector('#fold-adv > summary').outerHTML })`);
  assert.equal(await evaluate(`document.activeElement === document.querySelector('#fold-adv > summary')`), true,
    `first Shift+Tab wraps to the real last item when details are closed: ${JSON.stringify({ ...closedDetailsProbe, ...firstShiftTab })}`);
  await pressKey('Tab');
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-fav', 'Tab from the real last item wraps to the first');

  // Re-enter the modal from outside in both directions, then verify an open
  // details section contributes its final control to the tab order.
  const bodyTabIndex = await evaluate(`document.body.getAttribute('tabindex')`);
  try {
    await evaluate(`(() => { document.body.tabIndex = -1; document.body.focus(); })()`);
    assert.equal(await evaluate(`document.activeElement === document.body`), true, 'focus starts outside the modal');
    await pressKey('Tab');
    assert.equal(await evaluate(`document.activeElement.id`), 'btn-fav', 'Tab from outside the modal re-enters at the first item');
    await evaluate(`document.body.focus()`);
    assert.equal(await evaluate(`document.activeElement === document.body`), true, 'reverse re-entry also starts outside the modal');
    await pressKey('Tab', SHIFT);
    assert.equal(await evaluate(`document.activeElement === document.querySelector('#fold-adv > summary')`), true, 'Shift+Tab from outside the modal re-enters at the last item');
  } finally {
    await evaluate(bodyTabIndex === null ? `document.body.removeAttribute('tabindex')` : `document.body.setAttribute('tabindex', ${JSON.stringify(bodyTabIndex)})`);
  }

  await evaluate(`document.querySelector('#fold-adv > summary').focus()`);
  await pressKey(' ');
  assert.equal(await evaluate(`document.querySelector('#fold-adv').open`), true, 'Space opens the advanced details natively');
  await evaluate(`document.querySelector('#btn-fav').focus()`);
  await pressKey('Tab', SHIFT);
  assert.equal(await evaluate(`document.activeElement === document.querySelector('#adv-params input[aria-label="泛光 数值"]')`), true, 'expanded details contributes its actual final control');
  await pressKey('Tab', SHIFT);
  assert.equal(await evaluate(`document.activeElement === document.querySelector('#adv-params input[aria-label="泛光"]')`), true, 'Shift+Tab reaches the final slider natively');
  await pressKey('Tab');
  assert.equal(await evaluate(`document.activeElement === document.querySelector('#adv-params input[aria-label="泛光 数值"]')`), true, 'the final control is reachable by native forward Tab');
  await pressKey('Tab');
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-fav', 'Tab from the expanded final control wraps to the first item');
  await evaluate(`document.querySelector('#fold-adv > summary').focus()`);
  await pressKey(' ');
  assert.equal(await evaluate(`document.querySelector('#fold-adv').open`), false, 'Space closes advanced details natively');

  // Nested closed details keep only the summary visible at each closed level.
  await evaluate(`(() => {
    const fixture = document.createElement('div');
    fixture.id = 'trap-fixture';
    fixture.innerHTML = '<details id="trap-outer"><summary id="trap-outer-summary">Outer</summary><details id="trap-inner"><summary id="trap-inner-summary">Inner</summary><button id="trap-inner-button">Nested action</button></details></details><div id="trap-excluded"></div>';
    document.querySelector('#modal .insp-body').append(fixture);
  })()`);
  try {
    for (const [label, html] of [
      ['disabled button', '<button disabled>Excluded</button>'],
      ['disabled fieldset', '<fieldset disabled><button>Excluded</button></fieldset>'],
      ['aria-disabled button', '<button aria-disabled="true">Excluded</button>'],
      ['aria-disabled ancestor', '<div aria-disabled="true"><button>Excluded</button></div>'],
      ['negative tabindex', '<button tabindex="-1">Excluded</button>'],
      ['hidden button', '<button hidden>Excluded</button>'],
      ['hidden ancestor', '<div hidden><button>Excluded</button></div>'],
      ['aria-hidden ancestor', '<div aria-hidden="true"><button>Excluded</button></div>'],
      ['display:none ancestor', '<div class="hidden"><button>Excluded</button></div>'],
      ['inert ancestor', '<div inert><button>Excluded</button></div>'],
      ['visibility:hidden ancestor', '<div style="visibility:hidden"><button>Excluded</button></div>'],
      ['visibility:collapse ancestor', '<div style="visibility:collapse"><button>Excluded</button></div>'],
      ['content-visibility:hidden ancestor', '<div style="content-visibility:hidden"><button>Excluded</button></div>'],
    ]) {
      await evaluate(`document.querySelector('#trap-excluded').innerHTML = ${JSON.stringify(html)}`);
      await evaluate(`document.querySelector('#btn-fav').focus()`);
      await pressKey('Tab', SHIFT);
      assert.equal(await evaluate(`document.activeElement.id`), 'trap-outer-summary', `focus trap excludes ${label}, retaining the closed details summary`);
    }
    await evaluate(`document.querySelector('#trap-excluded').replaceChildren()`);

    for (const [outerOpen, innerOpen, expected] of [
      [false, false, 'trap-outer-summary'],
      [true, false, 'trap-inner-summary'],
      [true, true, 'trap-inner-button'],
      [false, true, 'trap-outer-summary'],
    ]) {
      await evaluate(`(() => {
        document.querySelector('#trap-outer').open = ${outerOpen};
        document.querySelector('#trap-inner').open = ${innerOpen};
        document.querySelector('#btn-fav').focus();
      })()`);
      await pressKey('Tab', SHIFT);
      assert.equal(await evaluate(`document.activeElement.id`), expected, `nested details: outer open=${outerOpen}, inner open=${innerOpen}`);
      await pressKey('Tab');
      assert.equal(await evaluate(`document.activeElement.id`), 'btn-fav', 'nested last item wraps forward to the first');
    }
    await evaluate(`(() => {
      const editor = document.querySelector('#trap-excluded');
      editor.contentEditable = 'plaintext-only';
      editor.focus();
    })()`);
    await pressKey('f');
    assert.equal(await evaluate(`document.querySelector('#trap-excluded').textContent`), 'f', 'editable text owns letter keys');
  } finally {
    await evaluate(`document.querySelector('#trap-fixture').remove()`);
  }

  const detailsInitiallyOpen = await evaluate(`document.querySelector('#fold-more').open`);
  assert.equal(detailsInitiallyOpen, false);
  await evaluate(`document.querySelector('#fold-more > summary').focus()`);
  await pressKey(' ');
  assert.equal(await evaluate(`document.querySelector('#fold-more').open`), true, 'Space keeps native details/summary activation');

  const intSync = await evaluate(`(() => {
    const number = document.querySelector('#modal input[type="number"][aria-label="旋臂数 数值"]');
    const slider = document.querySelector('#modal input[type="range"][aria-label="旋臂数"]');
    number.value = '5.5';
    number.dispatchEvent(new Event('change', { bubbles:true }));
    return { number:number.value, slider:slider.value, state:__fxList.getParams('exp.116').arms };
  })()`);
  assert.deepEqual(intSync, { number: '6', slider: '6', state: 6 }, 'fractional integer edits round and synchronize all sources');
  await evaluate(`document.querySelector('#modal [aria-label="旋臂数 数值"]').closest('.ctl').querySelector('.ctl-label').focus()`);
  await pressKey('Enter');
  assert.deepEqual(await evaluate(`[
    document.activeElement.ariaLabel, document.activeElement.value, __fxList.getParams('exp.116').arms,
    document.querySelector('#modal [aria-label="旋臂数 数值"]').value
  ]`), ['旋臂数', '3', 3, '3'], 'keyboard reset restores the default value, slider, input and focus');

  await clickAt('#btn-random');
  const seedLabel = await evaluate(`(() => {
    return [...document.querySelectorAll('#adv-params button.dice')].map(button => button.textContent);
  })()`);
  assert.ok(seedLabel.every((label) => label === '随机'), 'randomizing does not overwrite seed button labels');

  await evaluate(`__fxList.onOpen('misc.stardust')`);
  const rangeSync = await evaluate(`(() => {
    const number = document.querySelector('#modal input[type="number"][aria-label="星云浓度 数值"]');
    const slider = document.querySelector('#modal input[type="range"][aria-label="星云浓度"]');
    number.value = '1.03';
    number.dispatchEvent(new Event('change', { bubbles:true }));
    return { number:number.value, slider:slider.value, state:__fxList.getParams('misc.stardust').glow };
  })()`);
  assert.deepEqual(rangeSync, { number:'1.05', slider:'1.05', state:1.05 }, 'range numeric edits align to min-based step and synchronize all sources');

  for (const [id, label, key, value] of [
    ['explosion.implosion', '坍缩半径', 'radius', 0.88],
    ['misc.stardust', '泛光', 'bloom', 0.12],
  ]) {
    const number = `document.querySelector('#modal input[aria-label="${label} 数值"]')`;
    const values = () => evaluate(`[
      document.querySelector('#modal input[aria-label="${label}"]').valueAsNumber, ${number}.valueAsNumber,
      __fxList.getParams('${id}').${key}, __exportTest.live.p.${key} ?? __exportTest.live.adv.${key}
    ]`);
    await evaluate(`(() => {
      __fxList.onOpen('${id}');
      ${number}.value = '0.5';
      ${number}.dispatchEvent(new Event('change', { bubbles:true }));
      document.querySelector('#btn-reset').click();
      document.querySelector('#btn-export-json').click();
      ${number}.closest('details').open = true;
      ${number}.focus();
    })()`);
    const expected = [value, value, value, value];
    assert.deepEqual(await values(), expected, `${id} ${key}: reset aligns slider, number, state and player`);
    await pressKey('Backspace');
    assert.equal(await evaluate(`${number}.value`), '', 'clearing the selected number leaves an empty edit');
    await pressKey('Tab');
    assert.deepEqual(await values(), expected, `${id} ${key}: blur restores the unrounded default`);
  }

  const sheetReset = await evaluate(`(() => {
    __fxList.onOpen('light.prism');
    return { inst:__fxSheet.inst, disabled:document.querySelector('#sheet').getAttribute('aria-disabled'), width:document.querySelector('#sheet').width };
  })()`);
  assert.deepEqual(sheetReset, { inst: null, disabled: 'true', width: 0 }, 'old sheet is invalidated before delayed rendering');
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate(`Boolean(__fxSheet.inst && __fxSheet.inst.def.id === 'light.prism' && __fxSheet.done === __fxSheet.inst.total)`)) break;
    await pause(25);
  }
  assert.equal(await evaluate(`__fxSheet.inst.def.id`), 'light.prism', 'new sheet renders after invalidation');
  assert.equal(await evaluate(`document.querySelector('#sheet').getAttribute('aria-disabled')`), 'false', 'completed sheet becomes available after rendering');

  await evaluate(`document.querySelector('#sheet').focus()`);
  await evaluate(`(async () => {
    const sheet = __fxSheet, originalPaint = sheet._paint;
    sheet._paint = function(token) {
      this._paint = originalPaint;
      const renderFrame = this.inst.renderFrame.bind(this.inst);
      this.inst.renderFrame = frame => {
        const start = performance.now();
        while (performance.now() - start < 12) {}
        return renderFrame(frame);
      };
      originalPaint.call(this, token);
    };
    const { default:def } = await import('/src/effects/experimental/gid140.js');
    sheet.set(def, __fxList.getParams(def.id));
  })()`);
  let pendingSheet = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    pendingSheet = await evaluate(`Boolean(__fxSheet.inst && __fxSheet.done < __fxSheet.inst.total)`);
    if (pendingSheet) break;
    await pause(25);
  }
  assert.equal(pendingSheet, true, 'a sheet can be observed during a pending paint chunk');
  await evaluate(`(() => { const play = document.querySelector('#btn-play'); if (play.getAttribute('aria-label') === '暂停') play.click(); })()`);
  const scrubBeforePending = await evaluate(`document.querySelector('#scrub').value`);
  await clickAt('#sheet');
  assert.deepEqual(await evaluate(`(() => {
    const canvas = document.querySelector('#sheet');
    const afterClick = document.querySelector('#scrub').value;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', bubbles:true, cancelable:true }));
    return { afterClick, afterKey:document.querySelector('#scrub').value, disabled:canvas.getAttribute('aria-disabled'), tabIndex:canvas.tabIndex, text:canvas.getAttribute('aria-valuetext') };
  })()`), {
    afterClick:scrubBeforePending,
    afterKey:scrubBeforePending,
    disabled:'true', tabIndex:-1, text:'图集正在生成',
  }, 'pending sheet ignores click/keyboard seeking and is not exposed as operable');
  for (let attempt = 0; attempt < 400; attempt++) {
    if (await evaluate(`__fxSheet.done === __fxSheet.inst.total`)) break;
    await pause(25);
  }
  assert.equal(await evaluate(`({ done:__fxSheet.done, total:__fxSheet.inst.total, disabled:document.querySelector('#sheet').getAttribute('aria-disabled'), tabIndex:document.querySelector('#sheet').tabIndex })`)
    .then(({ done, total, disabled, tabIndex }) => done === total && disabled === 'false' && tabIndex === 0), true, 'completed paint enables the sheet slider');

  const snapshot = await evaluate(`(async () => {
    const { createEffect } = await import('/src/core/index.js');
    __fxList.onOpen('shield.hex');
    const initialFit = __fxSheet.fit;
    document.querySelector('#fold-more').open = false;
    const edit = (label, value) => {
      const input = document.querySelector('#modal input[aria-label="' + label + ' 数值"]');
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles:true }));
    };
    edit('重复', 2);
    const standard = createEffect(__fxSheet.def, __fxList.getParams('shield.hex'));
    const stripFit = __fxSheet.fit;
    document.querySelector('#btn-export').click();
    edit('半径', 0.4);
    edit('重复', 1);
    const describe = inst => ({ fit:inst.fit, radius:inst.p.radius, repeat:inst.repeat, aiming:inst.aim.active });
    return { expected:describe(standard), actual:describe(__exportTest.sheet), initialFit, stripFit,
      progress:document.querySelector('#btn-export span').textContent, total:standard.total };
  })()`);
  assert.ok(snapshot.expected.fit > 1, 'shield.hex needs automatic framing');
  assert.deepEqual([snapshot.initialFit, snapshot.stripFit], [snapshot.expected.fit, snapshot.expected.fit], 'filmstrip inherits framing on open and edit');
  assert.deepEqual(snapshot.actual, snapshot.expected, 'sheet uses a normally framed snapshot isolated from subsequent edits');
  assert.equal(snapshot.progress, '取消导出 · 1/' + snapshot.total, 'cancellable sheet progress includes repeated frames');
  const progressState = () => evaluate(`(() => {
    const button = document.querySelector('#btn-export');
    return [button.ariaBusy, button.style.getPropertyValue('--progress')];
  })()`);
  assert.deepEqual(await progressState(), ['true', (100 / snapshot.total) + '%']);
  await clickAt('#btn-export');
  assert.deepEqual(await progressState(), [null, ''], 'cancel clears the visible progress bar');
  assert.deepEqual(await evaluate(`__exportTest.finish()`), [true], 'sheet export was aborted before encoding finished');
  assert.deepEqual(await evaluate(`({ label:document.querySelector('#btn-export span').textContent, downloads:__exportTest.downloads, pending:__exportTest.pending, toast:document.querySelector('#toast').textContent })`),
    { label:'导出图集', downloads:0, pending:0, toast:'正在取消图集导出…' }, 'sheet export cancellation settles without download or stale UI');

  await clickAt('#btn-export-all');
  assert.equal(await evaluate(`document.querySelector('#btn-export-all span').textContent.startsWith('取消批量导出')`), true, 'batch export enters cancellable state');
  await clickAt('#btn-export-all');
  assert.deepEqual(await evaluate(`__exportTest.finish()`), [true], 'batch export was aborted before encoding finished');
  assert.equal(await evaluate(`({ label:document.querySelector('#btn-export-all span').textContent, downloads:__exportTest.downloads, pending:__exportTest.pending, busy:document.querySelector('#btn-export-all').hasAttribute('aria-busy') })`)
    .then(({ label, downloads, pending, busy }) => label === '批量导出' && downloads === 0 && pending === 0 && !busy), true, 'batch cancellation settles without download or stale progress');

  const frameState = () => evaluate(`(() => {
    const b = document.querySelector('#btn-export-frame');
    return { label:b.querySelector('span').textContent, busy:b.ariaBusy, disabled:b.ariaDisabled };
  })()`);
  const frameIdle = { label:'当前帧', busy:null, disabled:null };
  for (const action of ['switch', 'close']) {
    for (const selector of ['#btn-export', '#btn-export-all', '#btn-export-frame']) await clickAt(selector);
    assert.equal(await evaluate(`__exportTest.pending`), 3, `all three exports are pending before ${action}`);
    const toast = await evaluate(`document.querySelector('#toast').textContent`);
    if (action === 'switch') {
      await evaluate(`new Promise(resolve => {
        window.addEventListener('hashchange', () => resolve(), { once:true });
        location.hash = '#exp.117';
      })`);
    } else {
      await pressKey('Escape');
    }
    assert.deepEqual(await frameState(), frameIdle, `${action} immediately restores the frame button`);
    assert.deepEqual(await evaluate(`__exportTest.finish()`), [true, true, true], `${action} aborts sheet, batch and frame signals`);
    assert.deepEqual(await evaluate(`({ hidden:document.querySelector('#modal').classList.contains('hidden'),
      sheet:document.querySelector('#btn-export span').textContent, batch:document.querySelector('#btn-export-all span').textContent,
      busy:document.querySelector('#btn-export-all').hasAttribute('aria-busy'), downloads:__exportTest.downloads,
      pending:__exportTest.pending, toast:document.querySelector('#toast').textContent })`),
      { hidden:action === 'close', sheet:'导出图集', batch:'批量导出', busy:false, downloads:0, pending:0, toast },
      `${action} cancels all exports without stale downloads, progress or notifications`);
  }

  // Launch exports with the pointer still in the preview. Switch before either encoder returns.
  await evaluate(`__fxList.onOpen('shield.hit')`);
  await clickAt('#canvas-wrap');
  const aim = await evaluate(`(() => {
    document.querySelector('#btn-export-json').click();
    document.querySelector('#btn-export').click();
    const aiming = [__exportTest.live.aim.active, __exportTest.sheet.aim.active];
    const button = document.querySelector('#btn-export-frame');
    button.click();
    __fxList.onOpen('shield.hex');
    button.focus();
    return aiming;
  })()`);
  assert.deepEqual(aim, [true, false], 'temporary aim stays active only on the live player');
  await pressKey(' ');
  await pressKey(' ');
  assert.equal(await evaluate(`__exportTest.pending`), 3, 'duplicate frame activations start only one replacement');
  assert.deepEqual(await evaluate(`__exportTest.finish(2)`), [true, true]);
  assert.deepEqual(await frameState(), { label:'导出中…', busy:'true', disabled:'true' }, 'stale completion cannot reset the new frame button');
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-export-frame', 'busy frame button retains keyboard focus');
  assert.deepEqual(await evaluate(`__exportTest.finish()`), [false]);
  assert.deepEqual(await frameState(), frameIdle, 'successful frame export restores the button');
  assert.equal(await evaluate(`__exportTest.downloads`), 1, 'only the replacement downloads');
  assert.match(await evaluate(`document.querySelector('#toast').textContent`), /^shield\.hex-\d+\.png /);
  await clickAt('#btn-close');

  await evaluate(`location.hash = '#not-an-effect'`);
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await evaluate(`!location.hash`)) break;
    await pause(25);
  }
  assert.equal(await evaluate(`({ hidden:document.querySelector('#modal').classList.contains('hidden'), hash:location.hash })`)
    .then((state) => state.hidden && state.hash === ''), true, 'invalid hash returns to the matching list/URL state');

  assert.deepEqual(exceptions, [], 'browser runtime has no uncaught exceptions');
  console.log('UI interaction regressions: keyboard/focus, modal tab boundaries and nested details, search debounce, pressed state, numeric sync, sheet framing and readiness, cancellable exports, and hash recovery passed');
} finally {
  ws?.close();
  if (browser) {
    if (!browserSpawnError && !browserExit && browser.exitCode === null && browser.signalCode === null) browser.kill();
    if (browserClosed) await browserClosed;
  }
  server.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}
