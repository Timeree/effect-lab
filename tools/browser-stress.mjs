// Chromium CDP 压力检查；不依赖 Playwright。先启动 node server.mjs 5199。
// node tools/browser-stress.mjs [--duration 120000] [--url http://127.0.0.1:5199/]
// 触屏视口 + CPU 节流用于可重复压力检查，不能替代真实手机测试。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const arg = (key, fallback) => {
  const i = process.argv.indexOf('--' + key);
  return i < 0 ? fallback : process.argv[i + 1];
};
const duration = Number(arg('duration', 120000));
const baseURL = arg('url', 'http://127.0.0.1:5199/');
assert.ok(Number.isFinite(duration) && duration >= 1000);
const output = fs.mkdtempSync('/tmp/opencode/effectlab-stress-');
const port = 9700 + process.pid % 1000;
const chrome = spawn(process.env.CHROMIUM || 'chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=${output}/profile`, 'about:blank',
], { stdio: 'ignore' });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [], samples = [], downloads = [];
let ws, seq = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
try {
  let page;
  for (let i = 0; i < 80; i++) {
    try {
      const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      page = tabs.find((tab) => tab.type === 'page');
      if (page) break;
    } catch {}
    await delay(100);
  }
  assert.ok(page, 'Chromium 调试端口不可用');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const task = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) task.reject(new Error(JSON.stringify(message.error)));
      else task.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    } else if (message.method === 'Browser.downloadProgress' && message.params.state === 'completed') {
      downloads.push(message.params.guid);
    }
  };
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: output, eventsEnabled: true });
  await send('Page.navigate', { url: new URL('?debug=1', baseURL).href });
  for (let i = 0; i < 100; i++) {
    if (await evaluate('Boolean(window.__fxList && __fxList.rows.length)')) break;
    await delay(100);
  }
  assert.equal(await evaluate('__fxList.rows.length'), 156);
  assert.equal(await evaluate('__fxList.maxAnim'), 12, '触屏模式动画上限应为 12');
  await evaluate(`(() => {
    window.stress = { renders: 0, rendersDuringScroll: 0, maxSheets: 0, maxPicked: 0, longTasks: [], sweeps: 0 };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) stress.longTasks.push(+entry.duration.toFixed(1));
    }).observe({ type: 'longtask', buffered: false });
    const original = __fxList._ensure;
    __fxList._ensure = function(row) {
      const ready = original.call(this, row);
      if (row.inst && !row.inst.stressWrapped) {
        const render = row.inst.renderFrame;
        row.inst.renderFrame = function(...args) {
          stress.renders++;
          if (performance.now() < __fxList.scrollUntil) stress.rendersDuringScroll++;
          return render.apply(this, args);
        };
        row.inst.stressWrapped = true;
      }
      return ready;
    };
  })()`);
  const takeSample = async (stage) => {
    const snapshot = await evaluate(`({ stage: ${JSON.stringify(stage)}, scrollY, width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth, rows: __fxList.rows.length,
      sheets: __fxList.rows.filter(r => r.sheet).length, instances: __fxList.rows.filter(r => r.inst).length,
      sheetBytes: __fxList.rows.reduce((n,r) => n + (r.sheet ? r.sheet.width*r.sheet.height*4 : 0), 0),
      picked: __fxList.vis.length, coarse: matchMedia('(pointer:coarse)').matches, ...stress })`);
    snapshot.missingVisiblePosters = await evaluate('__fxList.rows.filter(r => r.anim && !r.poster).length');
    const { metrics } = await send('Performance.getMetrics');
    snapshot.heapBytes = metrics.find((entry) => entry.name === 'JSHeapUsedSize')?.value;
    samples.push(snapshot);
    console.log(JSON.stringify({ stage, heapMB: +(snapshot.heapBytes / 1048576).toFixed(1), sheets: snapshot.sheets, sheetMB: +(snapshot.sheetBytes / 1048576).toFixed(1), rendersDuringScroll: snapshot.rendersDuringScroll }));
    return snapshot;
  };
  await delay(1500);
  await takeSample('before');
  // 连续触发滚动 1.2s，再静置 0.8s，覆盖释放缓存和停滚补海报两条路径。
  await evaluate(`(() => {
    let direction = 1, moving = false;
    const begin = performance.now();
    window.stressTimer = setInterval(() => {
      const elapsed = performance.now() - begin;
      const move = elapsed % 2000 < 1200;
      if (move) {
        moving = true;
        const max = document.documentElement.scrollHeight - innerHeight;
        const next = Math.max(0, Math.min(max, scrollY + direction * innerHeight * 0.55));
        scrollTo(0, next);
        if (next === max || next === 0) { direction *= -1; stress.sweeps++; }
      } else if (moving) { moving = false; }
      stress.maxSheets = Math.max(stress.maxSheets, __fxList.rows.filter(r=>r.sheet).length);
      stress.maxPicked = Math.max(stress.maxPicked, __fxList.vis.length);
    }, 70);
  })()`);
  for (let elapsed = 0; elapsed < duration; elapsed += 15000) {
    await delay(Math.min(15000, duration - elapsed));
    await takeSample(`scroll-${Math.min(elapsed + 15000, duration)}`);
  }
  await evaluate('clearInterval(stressTimer); scrollTo(0,0)');
  await delay(2000);
  await takeSample('after-scroll');
  assert.equal(samples.at(-1).missingVisiblePosters, 0, '停滚后可见卡片须补齐海报');
  const image = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'mobile-library.png'), Buffer.from(image.data, 'base64'));
  await evaluate(`__fxList.onOpen('exp.116')`);
  await delay(15000);
  await takeSample('play-nebula-15s');
  const dialog = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'mobile-player.png'), Buffer.from(dialog.data, 'base64'));
  // 真正调用应用导出模块，检查大图集下载与超限前置拒绝。
  const exported = await evaluate(`(async () => {
    const { createEffect } = await import('/src/core/index.js');
    const { default: def } = await import('/src/effects/light/prism.js');
    const { exportSheet } = await import('/src/ui/exporter.js');
    const inst = createEffect(def, { size:256, frames:30, scale:2 }, { fit:false });
    const start = performance.now();
    const result = await exportSheet(inst);
    const ms = performance.now() - start;
    const large = createEffect(def, { size:256, frames:30, scale:8, repeat:8 }, { fit:false });
    let rendered = false, rejected = false;
    large.renderSheet = () => { rendered = true; throw Error('不应分配超限图集'); };
    try { await exportSheet(large); } catch (e) { rejected = e.message.includes('图集过大'); }
    return { ...result, ms: +ms.toFixed(1), rejectedBeforeRender: rejected && !rendered };
  })()`);
  await delay(1500);
  const files = fs.readdirSync(output).filter((name) => name.endsWith('.png') && !name.startsWith('mobile-'));
  const pngs = files.map((name) => {
    const buffer = fs.readFileSync(path.join(output, name));
    return { name, signature: buffer.subarray(0, 8).toString('hex'), width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), bytes: buffer.length };
  });
  await send('HeapProfiler.collectGarbage');
  await takeSample('after-export-gc');
  const report = { emulation: { width:390, height:844, cpuSlowdown:4, duration }, samples, exported, pngs, errors, output };
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, exported, pngs, errors }, null, 2));
  assert.equal(errors.length, 0, '浏览器不得出现未捕获异常');
  assert.ok(samples.every((sample) => sample.scrollWidth <= sample.width), '移动列表不得横向溢出');
  assert.equal(samples.at(-1).rendersDuringScroll, 0, '滚动与滚停缓冲期不得同步渲染列表帧');
  assert.ok(samples.at(-1).maxPicked <= 12);
  assert.ok(samples.at(-1).instances <= 40, '滚动结束后远离视口的特效实例应释放');
  assert.ok(exported.rejectedBeforeRender);
  assert.ok(pngs.some((png) => png.width === 15360 && png.height === 512 && png.signature === '89504e470d0a1a0a'));
} finally {
  ws?.close();
  chrome.kill();
}
