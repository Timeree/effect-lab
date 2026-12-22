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
  let downloads = 0;
  let pending = 0;
  const aborted = () => new DOMException('cancelled', 'AbortError');
  function yieldFor(signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(aborted()); return; }
      pending++;
      const timer = setTimeout(() => {
        pending--;
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, 80);
      const onAbort = () => {
        clearTimeout(timer);
        pending--;
        reject(aborted());
      };
      signal?.addEventListener('abort', onAbort, { once:true });
    });
  }
  export async function exportSheet(inst, { signal, onProgress } = {}) {
    onProgress?.(1, inst.total);
    await yieldFor(signal);
    downloads++;
    return { name:'test.png', w:inst.w, h:inst.h, bytes:1 };
  }
  export async function exportBatch(items, onProgress, { signal } = {}) {
    for (let i=0; i<items.length; i++) {
      onProgress?.(i + 1, items.length, items[i].def.name);
      await yieldFor(signal);
      downloads++;
    }
  }
  export async function exportFrame() { return { name:'test.png', w:1, h:1, bytes:1 }; }
  export function exportJSON() { return { name:'test.json' }; }
  window.__exportTest = { get downloads() { return downloads; }, get pending() { return pending; } };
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
  const pressKey = async (key, shift = false) => {
    const code = key === ' ' ? 'Space' : 'Tab', keyCode = key === ' ' ? 32 : 9;
    const params = { key, code, windowsVirtualKeyCode:keyCode, nativeVirtualKeyCode:keyCode, modifiers:shift ? 8 : 0,
      ...(key === ' ' ? { text:' ', unmodifiedText:' ' } : {}) };
    await send('Input.dispatchKeyEvent', { type:'keyDown', ...params });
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

  // A real Space key must activate focused native buttons rather than the player shortcut.
  await clickAt('#list .card');
  assert.equal(await evaluate(`!document.querySelector('#modal').classList.contains('hidden')`), true, 'a real card click opens the effect dialog');
  await evaluate(`document.querySelector('#btn-view').focus()`);
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-view', 'view button receives real focus');
  const playBeforeSpace = await evaluate(`document.querySelector('#btn-play').getAttribute('aria-label')`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ', unmodifiedText: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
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
  await clickAt('#btn-close');

  const categoryId = await evaluate(`(() => {
    const button = [...document.querySelectorAll('#cat-bar [data-cat]')].find(button => button.dataset.cat !== 'all');
    button.focus();
    return button.dataset.cat;
  })()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ', unmodifiedText: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  assert.equal(await evaluate(`document.activeElement?.dataset.cat`), categoryId, 'Space activation restores focus after rebuilding categories');

  // Modified shortcuts and events already claimed by another handler stay untouched.
  const motionBefore = await evaluate(`document.querySelector('#btn-motion').getAttribute('aria-pressed')`);
  await evaluate(`document.querySelector('#btn-motion').focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'm', code: 'KeyM', modifiers: 2, windowsVirtualKeyCode: 77, nativeVirtualKeyCode: 77 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'm', code: 'KeyM', modifiers: 2, windowsVirtualKeyCode: 77, nativeVirtualKeyCode: 77 });
  assert.equal(await evaluate(`document.querySelector('#btn-motion').getAttribute('aria-pressed')`), motionBefore, 'Ctrl+M does not toggle list motion');
  await evaluate(`document.body.addEventListener('keydown', e => { if (e.key === 'r') e.preventDefault(); }, { capture:true, once:true });`);
  await send('Input.dispatchKeyEvent', { type:'keyDown', key:'r', code:'KeyR', windowsVirtualKeyCode:82, nativeVirtualKeyCode:82 });
  await send('Input.dispatchKeyEvent', { type:'keyUp', key:'r', code:'KeyR', windowsVirtualKeyCode:82, nativeVirtualKeyCode:82 });
  assert.equal(await evaluate(`document.querySelector('#modal').classList.contains('hidden')`), true, 'defaultPrevented shortcut is not handled again');

  await evaluate(`__fxList.onOpen('exp.116')`);
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate(`Boolean(__fxSheet.inst && __fxSheet.done === __fxSheet.inst.total)`)) break;
    await pause(25);
  }
  assert.equal(await evaluate(`document.querySelector('#sheet').getAttribute('aria-disabled')`), 'false', 'completed sheet is keyboard-operable');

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
  await pressKey('Tab', true);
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
    await pressKey('Tab', true);
    assert.equal(await evaluate(`document.activeElement === document.querySelector('#fold-adv > summary')`), true, 'Shift+Tab from outside the modal re-enters at the last item');
  } finally {
    await evaluate(bodyTabIndex === null ? `document.body.removeAttribute('tabindex')` : `document.body.setAttribute('tabindex', ${JSON.stringify(bodyTabIndex)})`);
  }

  await evaluate(`document.querySelector('#fold-adv > summary').focus()`);
  await pressKey(' ');
  assert.equal(await evaluate(`document.querySelector('#fold-adv').open`), true, 'Space opens the advanced details natively');
  await evaluate(`document.querySelector('#btn-fav').focus()`);
  await pressKey('Tab', true);
  assert.equal(await evaluate(`document.activeElement === document.querySelector('#adv-params input[aria-label="泛光 数值"]')`), true, 'expanded details contributes its actual final control');
  await pressKey('Tab', true);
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
      await pressKey('Tab', true);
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
      await pressKey('Tab', true);
      assert.equal(await evaluate(`document.activeElement.id`), expected, `nested details: outer open=${outerOpen}, inner open=${innerOpen}`);
      await pressKey('Tab');
      assert.equal(await evaluate(`document.activeElement.id`), 'btn-fav', 'nested last item wraps forward to the first');
    }
  } finally {
    await evaluate(`document.querySelector('#trap-fixture').remove()`);
  }

  const detailsInitiallyOpen = await evaluate(`document.querySelector('#fold-more').open`);
  assert.equal(detailsInitiallyOpen, false);
  await evaluate(`document.querySelector('#fold-more > summary').focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ', unmodifiedText: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
  assert.equal(await evaluate(`document.querySelector('#fold-more').open`), true, 'Space keeps native details/summary activation');

  const intSync = await evaluate(`(() => {
    const number = document.querySelector('#modal input[type="number"][aria-label="旋臂数 数值"]');
    const slider = document.querySelector('#modal input[type="range"][aria-label="旋臂数"]');
    number.value = '5.5';
    number.dispatchEvent(new Event('change', { bubbles:true }));
    return { number:number.value, slider:slider.value, state:__fxList.getParams('exp.116').arms };
  })()`);
  assert.deepEqual(intSync, { number: '6', slider: '6', state: 6 }, 'fractional integer edits round and synchronize all sources');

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

  await clickAt('#btn-export');
  assert.equal(await evaluate(`document.querySelector('#btn-export span').textContent.startsWith('取消导出')`), true, 'sheet export enters a cancellable state');
  await clickAt('#btn-export');
  await pause(120);
  assert.deepEqual(await evaluate(`({ label:document.querySelector('#btn-export span').textContent, downloads:__exportTest.downloads, pending:__exportTest.pending, toast:document.querySelector('#toast').textContent })`),
    { label:'导出图集', downloads:0, pending:0, toast:'正在取消图集导出…' }, 'sheet export cancellation settles without download or stale UI');

  await clickAt('#btn-export-all');
  assert.equal(await evaluate(`document.querySelector('#btn-export-all span').textContent.startsWith('取消批量导出')`), true, 'batch export enters cancellable state');
  await clickAt('#btn-export-all');
  await pause(120);
  assert.equal(await evaluate(`({ label:document.querySelector('#btn-export-all span').textContent, downloads:__exportTest.downloads, pending:__exportTest.pending, busy:document.querySelector('#btn-export-all').hasAttribute('aria-busy') })`)
    .then(({ label, downloads, pending, busy }) => label === '批量导出' && downloads === 0 && pending === 0 && !busy), true, 'batch cancellation settles without download or stale progress');

  await clickAt('#btn-export');
  await clickAt('#btn-export-all');
  assert.equal(await evaluate(`__exportTest.pending`), 2, 'both export types are awaiting work before effect switch');
  const toastBeforeSwitch = await evaluate(`document.querySelector('#toast').textContent`);
  await evaluate(`location.hash = '#exp.117'`);
  await pause(120);
  assert.equal(await evaluate(`document.querySelector('#btn-export-all span').textContent`), '批量导出', 'switching effects resets batch export UI');
  assert.equal(await evaluate(`document.querySelector('#btn-export-all').hasAttribute('aria-busy')`), false);
  assert.equal(await evaluate(`document.querySelector('#btn-export span').textContent`), '导出图集', 'switching effects resets sheet export UI');
  const afterBatchSwitch = await evaluate(`({ downloads:__exportTest.downloads, pending:__exportTest.pending, toast:document.querySelector('#toast').textContent })`);
  assert.deepEqual(afterBatchSwitch, { downloads:0, pending:0, toast:toastBeforeSwitch }, 'switched-away tasks cannot download or overwrite newer UI');

  await clickAt('#btn-export');
  await clickAt('#btn-export-all');
  assert.equal(await evaluate(`__exportTest.pending`), 2, 'both export types are awaiting bounded work before close');
  await send('Input.dispatchKeyEvent', { type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27, nativeVirtualKeyCode:27 });
  await send('Input.dispatchKeyEvent', { type:'keyUp', key:'Escape', code:'Escape', windowsVirtualKeyCode:27, nativeVirtualKeyCode:27 });
  await pause(120);
  assert.deepEqual(await evaluate(`({ hidden:document.querySelector('#modal').classList.contains('hidden'), sheet:document.querySelector('#btn-export span').textContent, batch:document.querySelector('#btn-export-all span').textContent, busy:document.querySelector('#btn-export-all').hasAttribute('aria-busy'), downloads:__exportTest.downloads, pending:__exportTest.pending })`),
    { hidden:true, sheet:'导出图集', batch:'批量导出', busy:false, downloads:0, pending:0 }, 'closing cancels both exports without stale downloads or progress');

  await evaluate(`location.hash = '#not-an-effect'`);
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await evaluate(`!location.hash`)) break;
    await pause(25);
  }
  assert.equal(await evaluate(`({ hidden:document.querySelector('#modal').classList.contains('hidden'), hash:location.hash })`)
    .then((state) => state.hidden && state.hash === ''), true, 'invalid hash returns to the matching list/URL state');

  assert.deepEqual(exceptions, [], 'browser runtime has no uncaught exceptions');
  console.log('UI interaction regressions: native keyboard/focus, modal tab boundaries and nested details, pressed state, numeric sync, pending/completed sheet states, cancellable exports, and hash recovery passed');
} finally {
  ws?.close();
  if (browser) {
    if (!browserSpawnError && !browserExit && browser.exitCode === null && browser.signalCode === null) browser.kill();
    if (browserClosed) await browserClosed;
  }
  server.close();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}
