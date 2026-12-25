// Chromium CDP 压力检查；不依赖 Playwright。先启动 node server.mjs 5199。
// node tools/browser-stress.mjs [--duration 120000] [--url http://127.0.0.1:5199/]
// 加 --interactions 单独测量大尺寸播放、滑杆、暂停预取和瞄准。
// 触屏视口 + CPU 节流用于可重复压力检查，不能替代真实手机测试。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import EFFECTS from '../src/effects/index.js';
import { measureInteractions } from './measure-interactions.mjs';

const expectedEffectIDs = EFFECTS.map((effect) => effect.id).sort();
assert.equal(new Set(expectedEffectIDs).size, expectedEffectIDs.length, '源码特效 ID 必须唯一');

const arg = (key, fallback) => {
  const i = process.argv.indexOf('--' + key);
  return i < 0 ? fallback : process.argv[i + 1];
};
const duration = Number(arg('duration', 120000));
const cpuSlowdown = Number(arg('cpu', 4));
assert.ok(Number.isFinite(cpuSlowdown) && cpuSlowdown >= 1);
const baseURL = arg('url', 'http://127.0.0.1:5199/');
const allPlayback = process.argv.includes('--all-playback');
assert.ok(Number.isFinite(duration) && duration >= 1000);
fs.mkdirSync('/tmp/opencode', { recursive: true });
const output = fs.mkdtempSync('/tmp/opencode/effectlab-stress-');
const chrome = spawn(process.env.CHROMIUM || 'chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--remote-debugging-port=0', `--user-data-dir=${output}/profile`, 'about:blank',
], { stdio: 'ignore' });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [], samples = [], downloads = [];
const downloadNames = new Map();
let ws, seq = 0;
const pending = new Map();
let wsFailure;
const rejectPending = (detail) => {
  wsFailure ||= new Error(`CDP connection closed${detail ? `: ${detail}` : ''}`);
  for (const task of pending.values()) task.reject(wsFailure);
  pending.clear();
  return wsFailure;
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  if (!ws || ws.readyState !== WebSocket.OPEN || wsFailure) {
    reject(wsFailure || new Error('CDP connection closed: WebSocket is not open'));
    return;
  }
  const id = ++seq;
  pending.set(id, { resolve, reject });
  try {
    ws.send(JSON.stringify({ id, method, params }));
  } catch (error) {
    pending.delete(id);
    reject(error);
  }
});
async function run() {
  let page;
  const startupDeadline = Date.now() + 10000;
  while (!page && Date.now() < startupDeadline) {
    try {
      const activePort = Number((await fs.promises.readFile(path.join(output, 'profile', 'DevToolsActivePort'), 'utf8')).split(/\r?\n/, 1)[0]);
      assert.ok(Number.isInteger(activePort) && activePort > 0 && activePort <= 65535, 'Chromium DevToolsActivePort contains an invalid port');
      const response = await fetch(`http://127.0.0.1:${activePort}/json/list`, {
        signal: AbortSignal.timeout(Math.min(1000, startupDeadline - Date.now())),
      });
      assert.ok(response.ok, `Chromium /json/list returned HTTP ${response.status}`);
      const tabs = await response.json();
      page = tabs.find((tab) => tab.type === 'page');
    } catch {}
    if (!page) await delay(Math.min(100, Math.max(0, startupDeadline - Date.now())));
  }
  assert.ok(page, 'Chromium DevTools endpoint did not start (DevToolsActivePort or /json/list unavailable)');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onclose = ({ code, reason }) => rejectPending(`WebSocket close ${code}${reason ? `: ${reason}` : ''}`);
  ws.onerror = () => rejectPending('WebSocket error');
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const task = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) task.reject(new Error(JSON.stringify(message.error)));
      else task.resolve(message.result);
    } else if (message.method === 'Inspector.targetCrashed' || message.method === 'Inspector.detached') {
      // 渲染进程退出时浏览器 WebSocket 可能仍然连接，不能让整组播放审计永久挂起。
      rejectPending(`${message.method}: ${message.params?.reason || 'renderer unavailable'}; reports: ${output}`);
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    } else if (message.method === 'Browser.downloadWillBegin') {
      downloadNames.set(message.params.guid, message.params.suggestedFilename);
    } else if (message.method === 'Browser.downloadProgress' && message.params.state === 'completed') {
      downloads.push({
        guid: message.params.guid,
        state: message.params.state,
        name: downloadNames.get(message.params.guid),
        receivedBytes: message.params.receivedBytes,
        filePath: message.params.filePath,
      });
    }
  };
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(wsFailure || new Error('CDP connection closed: WebSocket error')), { once: true });
    ws.addEventListener('close', () => reject(wsFailure || new Error('CDP connection closed before open')), { once: true });
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Inspector.enable');
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: output, eventsEnabled: true });
  await send('Page.navigate', { url: new URL('?debug=1', baseURL).href });
  for (let i = 0; i < 100; i++) {
    if (await evaluate('Boolean(window.__fxList && __fxList.rows.length)')) break;
    await delay(100);
  }
  const browserEffectIDs = await evaluate('__fxList.rows.map(row => row.def.id)');
  assert.equal(new Set(browserEffectIDs).size, browserEffectIDs.length, '浏览器特效 ID 必须唯一');
  assert.deepEqual([...new Set(browserEffectIDs)].sort(), expectedEffectIDs,
    '浏览器 bundle 特效 ID 必须与当前源码全量 ID 集合严格一致');
  assert.equal(await evaluate('__fxList.maxAnim'), 12, '触屏模式动画上限应为 12');
  if (process.argv.includes('--interactions')) {
    await delay(1500);
    const report = { cpuSlowdown, ...await evaluate(`(${measureInteractions.toString()})()`) };
    fs.writeFileSync(path.join(output, 'interactions.json'), JSON.stringify({ ...report, errors }, null, 2));
    console.log(JSON.stringify({ output, ...report, errors }, null, 2));
    assert.deepEqual(errors, []);
    assert.ok(report.playback.distinct > 1, '大尺寸预览须实际播放');
    assert.ok(report.resize.paints > 1 && report.params.paints > 1, '连续拖动期间也须更新预览，不只在停止后绘制');
    assert.ok(report.aim.paints > 1, '指针移动期间须实际更新画面');
    assert.deepEqual(report.final, { size: 192, turb: 0.94, frame: 5, paused: true });
    assert.equal(report.previewDiff, 0, '最后一次输入必须渲染出正确的静态像素');
    return;
  }
  await evaluate(`(() => {
    window.stress = { renders: 0, rendersDuringScroll: 0, maxSheets: 0, maxPicked: 0, longTasks: [], renderCosts: {}, uiTaskCosts: {}, sweeps: 0 };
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
          const start = performance.now();
          const result = render.apply(this, args);
          const ms = performance.now() - start;
          const cost = stress.renderCosts[row.def.id] ||= { max:0, sum:0, count:0, size:this.w };
          cost.max = Math.max(cost.max, ms); cost.sum += ms; cost.count++;
          return result;
        };
        row.inst.stressWrapped = true;
      }
      return ready;
    };
    for (const name of ['_poster', '_pumpStep', '_build']) {
      const originalMethod = __fxList[name];
      __fxList[name] = function(...args) {
        const start = performance.now();
        const result = originalMethod.apply(this, args);
        const ms = performance.now() - start;
        const cost = stress.uiTaskCosts[name] ||= { max:0, sum:0, count:0, over16:0, over50:0 };
        cost.max = Math.max(cost.max, ms); cost.sum += ms; cost.count++;
        if (ms > 16) cost.over16++;
        if (ms > 50) cost.over50++;
        return result;
      };
    }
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
    snapshot.layoutCount = metrics.find((entry) => entry.name === 'LayoutCount')?.value;
    samples.push(snapshot);
    console.log(JSON.stringify({ stage, heapMB: +(snapshot.heapBytes / 1048576).toFixed(1), sheets: snapshot.sheets,
      sheetMB: +(snapshot.sheetBytes / 1048576).toFixed(1), rendersDuringScroll: snapshot.rendersDuringScroll,
      missingVisiblePosters: snapshot.missingVisiblePosters, longTasks: snapshot.longTasks.length, layoutCount: snapshot.layoutCount,
      uiTaskMaxMs: Object.fromEntries(Object.entries(snapshot.uiTaskCosts).map(([name, value]) => [name, +value.max.toFixed(1)])) }));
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
  const afterScroll = await takeSample('after-scroll');
  fs.writeFileSync(path.join(output, 'list.json'), JSON.stringify(afterScroll, null, 2));
  assert.equal(afterScroll.missingVisiblePosters, 0, '停滚后可见卡片须补齐海报');
  const image = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'mobile-library.png'), Buffer.from(image.data, 'base64'));
  let livePlayback = await evaluate(`(async () => {
    const reps = [
      ['light','light.prism'],['flash','flash.crosscut'],['muzzle','muzzle.ion'],
      ['explosion','explosion.petals'],['shockwave','shockwave.echo'],['shield','shield.iris'],
      ['magic','magic.lotusbloom'],['projectile','projectile.comet'],['misc','misc.aurora'],['experimental','exp.116'],
    ];
    const result=[];
    for (const [category,id] of reps) {
      __fxList.onOpen(id);
      await new Promise(r=>setTimeout(r,500));
      const frame=Number(document.querySelector('#scrub').value);
      result.push({category,id,frame,advanced:frame!==0});
    }
    return result;
  })()`);
  if (allPlayback) {
    livePlayback = [];
    const categories = await evaluate(`[...new Set(__fxList.rows.map(r=>r.def.category))]`);
    for (const category of categories) {
      const results = await evaluate(`(async () => {
        const defs=__fxList.rows.map(r=>r.def).filter(d=>d.category===${JSON.stringify(category)});
        const result=[];
        for (const def of defs) {
          __fxList.onOpen(def.id);
          const seen=new Set(), empty=new Set(), gaps=[];
          let last=performance.now();
          const preview=document.querySelector('#preview'), scrub=document.querySelector('#scrub');
          const sample=()=>{
            const now=performance.now(); gaps.push(now-last); last=now;
            const frame=Number(scrub.value); seen.add(frame);
            const data=preview.getContext('2d').getImageData(0,0,preview.width,preview.height).data;
            let alpha=0; for(let i=3;i<data.length;i+=4)alpha+=data[i];
            if(alpha===0)empty.add(frame);
          };
          const observer=new MutationObserver(sample);
          observer.observe(scrub,{attributes:true,attributeFilter:['aria-valuetext']});
          // Observe at least one entire natural cycle plus its end hold.
          const ms=Math.max(1800,(def.frames||12)/def.fps*1000+(def.hold||0)*1000+600);
          await new Promise(r=>setTimeout(r,ms));
          observer.disconnect();
          result.push({category:def.category,id:def.id,frames:def.frames||12,observed:seen.size,
            advanced:seen.size>=2,emptyFrames:[...empty],maxFrameGap:+Math.max(0,...gaps).toFixed(1),duration:Math.round(ms)});
        }
        return result;
      })()`);
    livePlayback.push(...results);
    console.log(JSON.stringify({playbackCategory:category,effects:results.length,stalled:results.filter(r=>!r.advanced).map(r=>r.id)}));
    fs.writeFileSync(path.join(output,'playback.json'),JSON.stringify(livePlayback,null,2));
    }
    const playbackIDs = livePlayback.map((item) => item.id);
    assert.equal(new Set(playbackIDs).size, playbackIDs.length, '完整播放审计中每个特效只能出现一次');
    assert.deepEqual([...new Set(playbackIDs)].sort(), expectedEffectIDs,
      '--all-playback 审计 ID 必须与当前源码全量 ID 集合严格一致');
    assert.ok(livePlayback.every(item=>item.advanced),'每个特效都必须实际推进播放帧');
    for (const id of ['exp.116','exp.132']) {
      const effect = livePlayback.find((item) => item.id === id);
      assert.ok(effect, `完整播放审计必须包含 ${id}`);
      assert.equal(effect.observed, effect.frames, `${id} 在节流播放中不得漏帧`);
    }
    const meteor = livePlayback.find((item) => item.id === 'misc.meteortrail');
    assert.ok(meteor, '完整播放审计必须包含流星雨');
    assert.equal(meteor.emptyFrames.length, 0, '流星雨整轮播放不得出现全透明帧');
  }
  await evaluate(`__fxList.onOpen('light.prism')`);
  await delay(250);
  // 观察实际写入的进度后就取消；固定等 60/80ms 可能已下载完，下一次点击反而又启动了一次导出。
  const uiCancel = await evaluate(`(async () => {
    const button = document.querySelector('#btn-export'), label = button.querySelector('span');
    const cancelAfterProgress = () => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { observer.disconnect(); reject(Error('等待图集进度超时')); }, 10000);
      const observer = new MutationObserver(() => {
        if (!/^取消导出 · [1-9]/.test(label.textContent)) return;
        observer.disconnect(); clearTimeout(timeout);
        button.click();
        resolve(label.textContent === '导出图集');
      });
      observer.observe(label, { childList: true });
      button.click();
    });
    const requested = await cancelAfterProgress(), restarted = await cancelAfterProgress();
    return { requested, restarted, label:label.textContent, toast:document.querySelector('#toast').textContent };
  })()`);
  // Exercise the successful app-button path with a small sheet; the later direct
  // large export below continues to cover the existing pressure limits.
  await evaluate(`__fxList.onOpen('light.prism')`);
  const uiDownloadStart = downloads.length;
  await evaluate(`(() => {
    const set = (selector, value) => {
      const input = document.querySelector(selector);
      input.value = String(value);
      input.dispatchEvent(new Event('change', { bubbles:true }));
    };
    set('#quick-params input[aria-label="尺寸 数值"]', 16);
    set('#quick-params input[aria-label="帧数 数值"]', 2);
    set('#adv-params input[aria-label="重复 数值"]', 1);
    set('#adv-params input[aria-label="导出放大 数值"]', 1);
    document.querySelector('#btn-export').click();
  })()`);
  for (let i = 0; i < 100 && downloads.length === uiDownloadStart; i++) await delay(100);
  const uiDownload = downloads.at(-1);
  assert.ok(uiDownload && downloads.length === uiDownloadStart + 1, 'UI 图集导出必须收到恰好一个 completed 下载事件');
  assert.ok(uiDownload.name?.startsWith('light_prism_') && uiDownload.name.endsWith('.png'),
    'UI completed 下载事件必须指向当前特效的 PNG 文件名');
  const uiPNGPath = uiDownload.filePath || path.join(output, uiDownload.name);
  assert.ok(fs.existsSync(uiPNGPath), 'UI completed 下载事件对应的 PNG 文件必须已落盘');
  const uiPNG = fs.readFileSync(uiPNGPath);
  assert.equal(uiPNG.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'UI 下载文件必须具有 PNG 文件头');
  assert.ok(uiPNG.length >= 24, 'UI 下载 PNG 必须包含尺寸信息');
  const uiDownloadEvidence = { ...uiDownload, signature: uiPNG.subarray(0, 8).toString('hex'),
    width: uiPNG.readUInt32BE(16), height: uiPNG.readUInt32BE(20), bytes: uiPNG.length };
  assert.deepEqual([uiDownloadEvidence.width, uiDownloadEvidence.height], [32, 16], 'UI 导出须使用面板的 16px、2 帧参数');
  await evaluate(`__fxList.onOpen('exp.116')`);
  await delay(15000);
  await takeSample('play-nebula-15s');
  const dialog = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(output, 'mobile-player.png'), Buffer.from(dialog.data, 'base64'));
  // 真正调用应用导出模块，检查大图集下载与超限前置拒绝。
  const largeParams = { size: 256, frames: 30, scale: 2 };
  const largeDownloadStart = downloads.length;
  const exported = await evaluate(`(async () => {
    const { createEffect } = await import('/src/core/index.js');
    const def = __fxList.byId.get('light.prism').def;
    const { exportSheet: sourceExport, renderSheetCanvas } = await import('/src/ui/exporter.js');
    // 走实际构建入口（含 Worker）；旧版没有此调试接口，走原模块。
    const exportSheet = window.__fxExportSheet ?? sourceExport;
    const small = createEffect(def, { size:64, frames:8, scale:2 }, { fit:false });
    const expected = small.renderSheet();
    const expectedCanvas = document.createElement('canvas');
    expectedCanvas.width=expected.w; expectedCanvas.height=expected.h;
    expectedCanvas.getContext('2d').putImageData(new ImageData(expected.data,expected.w,expected.h),0,0);
    const expectedPixels = expectedCanvas.getContext('2d').getImageData(0,0,expected.w,expected.h).data;
    const canvas = await renderSheetCanvas(small);
    const actual = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const pixelDiffSample = { size:small.w, frames:small.total, scale:small.adv.scale };
    let pixelDiff = 0;
    for (let i=0;i<actual.length;i++) if (actual[i]!==expectedPixels[i]) pixelDiff++;
    expectedCanvas.width=expectedCanvas.height=0;
    canvas.width = canvas.height = 0;
    const cancelled = createEffect(def, { size:64, frames:8, scale:1 }, { fit:false });
    const controller = new AbortController(); let cancelledFrames = 0, cancelName = '';
    try { await renderSheetCanvas(cancelled, { signal:controller.signal, onProgress(n) { cancelledFrames=n; if(n===2) controller.abort(); } }); }
    catch(e) { cancelName=e.name; }
    const atCancel = cancelledFrames; await new Promise(r=>setTimeout(r,100));
    const inst = createEffect(def, ${JSON.stringify(largeParams)}, { fit:false });
    let ticks=0, maxTickGap=0, lastTick=performance.now();
    const timer=setInterval(()=>{const now=performance.now();maxTickGap=Math.max(maxTickGap,now-lastTick);lastTick=now;ticks++},20);
    const start = performance.now();
    const result = await exportSheet(inst);
    const ms = performance.now() - start;
    // 计入末次心跳到下载完成的尾段，不能漏掉最后一段同步阻塞。
    maxTickGap = Math.max(maxTickGap, performance.now() - lastTick);
    clearInterval(timer);
    const large = createEffect(def, { size:256, frames:30, scale:8, repeat:8 }, { fit:false });
    let rendered = false, rejected = false;
    large.renderFrameScaled = large.renderSheet = () => { rendered = true; throw Error('不应分配超限图集'); };
    try { await exportSheet(large); } catch (e) { rejected = e.message.includes('图集过大'); }
    return { ...result, ms: +ms.toFixed(1), heartbeatTicks:ticks, maxTickGap:+maxTickGap.toFixed(1), pixelDiff, pixelDiffSample,
      cancelName, cancelledFrames, progressAfterCancel:cancelledFrames-atCancel, rejectedBeforeRender: rejected && !rendered };
  })()`);
  await delay(1500);
  await send('HeapProfiler.collectGarbage');
  await takeSample('after-export-gc');

  // 性能采样结束后才回传落盘 PNG；只认本次 exportSheet 对应的 completed 事件。
  for (let i = 0; i < 100 && downloads.length === largeDownloadStart; i++) await delay(100);
  assert.equal(downloads.length, largeDownloadStart + 1, '大图集导出必须收到恰好一个 completed 下载事件');
  const largeDownload = downloads.at(-1);
  assert.equal(largeDownload.name, exported.name, '大图集下载文件名必须与导出结果一致');
  const largePath = largeDownload.filePath || path.join(output, largeDownload.name);
  const files = fs.readdirSync(output).filter((name) => name.endsWith('.png') && !name.startsWith('mobile-'));
  let largePNG;
  const pngs = files.map((name) => {
    const file = path.join(output, name);
    const buffer = fs.readFileSync(file);
    if (file === largePath) largePNG = buffer;
    return { name, signature: buffer.subarray(0, 8).toString('hex'), width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), bytes: buffer.length };
  });
  assert.ok(largePNG, '大图集 completed 下载事件对应的 PNG 文件必须已落盘');
  assert.equal(largePNG.length, exported.bytes, '落盘大图集字节数必须与导出 Blob 一致');
  assert.equal(largePNG.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.deepEqual([largePNG.readUInt32BE(16), largePNG.readUInt32BE(20)], [15360, 512], '解码前检查大图集尺寸');
  const largePixels = await evaluate(`(async () => {
    const { createEffect } = await import('/src/core/index.js');
    const { default: def } = await import('/src/effects/light/prism.js');
    const params = ${JSON.stringify(largeParams)};
    const ref = createEffect(def, params, { fit:false });
    const { w, h } = ref, { scale } = params;
    const fw = w * scale, fh = h * scale;
    const binary = atob('${largePNG.toString('base64')}');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    // 除解码位图外只保留单帧画布。原尺寸快照先经过 Canvas 预乘/反预乘，再独立做最近邻取样。
    const source = new OffscreenCanvas(w, h), frame = new OffscreenCanvas(fw, fh);
    let bitmap;
    try {
      bitmap = await createImageBitmap(new Blob([bytes], { type:'image/png' }));
      const src = source.getContext('2d', { willReadFrequently:true });
      const dst = frame.getContext('2d', { willReadFrequently:true });
      let largePixelDiff = 0, largeFramesCompared = 0, largePixelsCompared = 0;
      for (let i = 0; i < ref.total; i++) {
        src.putImageData(new ImageData(ref.snapshot(i).data, w, h), 0, 0);
        dst.clearRect(0, 0, fw, fh);
        dst.drawImage(bitmap, i * fw, 0, fw, fh, 0, 0, fw, fh);
        const expected = new Uint32Array(src.getImageData(0, 0, w, h).data.buffer);
        const actual = new Uint32Array(dst.getImageData(0, 0, fw, fh).data.buffer);
        for (let y = 0; y < fh; y++) {
          const row = Math.floor(y / scale) * w;
          for (let x = 0; x < fw; x++) {
            if (actual[y * fw + x] !== expected[row + Math.floor(x / scale)]) largePixelDiff++;
          }
        }
        largeFramesCompared++;
        largePixelsCompared += actual.length;
      }
      return { largeWidth:bitmap.width, largeHeight:bitmap.height, largeFramesCompared, largePixelsCompared, largePixelDiff };
    } finally {
      bitmap?.close();
      source.width = source.height = frame.width = frame.height = 0;
    }
  })()`);
  Object.assign(exported, largePixels);
  const report = { emulation: { width:390, height:844, cpuSlowdown, duration }, samples, livePlayback, uiCancel, uiDownload: uiDownloadEvidence, exported, downloads, pngs, errors, output };
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, exported, pngs, errors }, null, 2));
  assert.equal(errors.length, 0, '浏览器不得出现未捕获异常');
  assert.equal(afterScroll.longTasks.length, 0, '列表滚动和停滚补海报期间不得出现 50ms 以上长任务');
  assert.ok(samples.every((sample) => sample.scrollWidth <= sample.width), '移动列表不得横向溢出');
  assert.equal(samples.at(-1).rendersDuringScroll, 0, '滚动与滚停缓冲期不得同步渲染列表帧');
  assert.ok(samples.at(-1).maxPicked <= 12);
  assert.ok(samples.at(-1).instances <= 40, '滚动结束后远离视口的特效实例应释放');
  assert.ok(exported.rejectedBeforeRender);
  assert.equal(exported.pixelDiff, 0, '异步图集须与同步图集逐像素一致');
  assert.deepEqual([exported.largeWidth, exported.largeHeight, exported.largeFramesCompared], [15360, 512, 30], '落盘大图集必须解码并核对全部 30 帧');
  assert.equal(exported.largePixelsCompared, 15360 * 512, '落盘大图集必须覆盖每个像素');
  assert.equal(exported.largePixelDiff, 0, '落盘大图集须与独立快照最近邻放大后的 RGBA 逐像素一致');
  assert.equal(exported.cancelName, 'AbortError');
  assert.equal(exported.progressAfterCancel, 0, '取消后不得遗留帧任务');
  // 20ms 心跳，快速导出不一定够 10 次；仍要求每 40ms 至少一次（至多要求 10 次），并检查最长阻塞。
  assert.ok(exported.heartbeatTicks >= Math.min(10, Math.floor(exported.ms / 40)), '导出期间 UI 心跳定时器应持续运行');
  assert.ok(exported.maxTickGap < 500, '导出期间主线程应定期响应事件循环');
  assert.equal(uiCancel.requested, true, '图集导出按钮显示取消与进度');
  assert.equal(uiCancel.label, '导出图集', 'UI 取消后恢复按钮标签');
  assert.equal(uiCancel.restarted, true, '取消后可以立即重新开始导出');
  assert.equal(downloads.length, 2, '已取消任务不得产生额外下载');
  assert.ok(downloads.some((download) => download.guid === uiDownload.guid), 'UI 成功下载必须包含浏览器 completed 事件证据');
  assert.ok(livePlayback.filter((item) => item.advanced).length >= 9, '各分类代表特效应能推进实时播放');
  assert.ok(pngs.some((png) => png.width === 15360 && png.height === 512 && png.signature === '89504e470d0a1a0a'));
}

try {
  await run();
} finally {
  ws?.close();
  chrome.kill();
}
