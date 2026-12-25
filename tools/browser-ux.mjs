// Chromium/CDP 真实用户输入检查；零 Playwright 依赖。
// 用法：node tools/browser-ux.mjs --url http://127.0.0.1:5199/ --timeout 45000
// 先构建并启动本地服务器。视口模拟不能代替真实设备/辅助技术测试。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import '../src/effects/index.js';
import { createEffect, listEffects } from '../src/core/index.js';
import { verifyRenderWorker } from './worker-regression.mjs';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : process.argv[at + 1];
};
const baseURL = arg('url', 'http://127.0.0.1:5199/');
const timeout = Number(arg('timeout', 45000));
const effects = listEffects();
const effectCount = effects.length;
const restEffects = effects.filter((def) => !def.loop && def.hold > 0).sort((a, b) => b.hold - a.hold);
const pointerEffect = effects.find((def) => def.interactive && def.schema.some((field) => field.key === 'angle'))
  || effects.find((def) => def.interactive);
const hasTransparentLastFrame = (def) => {
  const inst = createEffect(def, {
    ...def.params, seed: 1, size: 64, zoom: 1, frames: def.frames || 12,
    speed: 1, repeat: 1, loop: def.loop, scale: 1, alphaLevels: 0, ...def.post,
  }, { fit: false });
  const data = inst.renderFrame(inst.frames - 1).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false;
  return true;
};
assert.ok(Number.isFinite(timeout) && timeout >= 1000, '--timeout 必须是至少 1000ms 的数字');
assert.ok(effectCount > 0, 'src/core registry 没有注册特效');
assert.ok(restEffects.length, 'registry 中没有带自然 rest 的单次特效');
assert.ok(pointerEffect, 'registry 中没有声明交互的特效');
const restEffect = restEffects.find(hasTransparentLastFrame) || restEffects[0];
const testsTransparentLastFrame = hasTransparentLastFrame(restEffect);

fs.mkdirSync('/tmp/opencode', { recursive: true });
const output = fs.mkdtempSync('/tmp/opencode/effectlab-ux-');
const profile = path.join(output, 'profile');
const activePortFile = path.join(profile, 'DevToolsActivePort');
const chrome = spawn(process.env.CHROMIUM || 'chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const chromeStartupTimeout = 20_000;
const chromeStartupDeadline = Date.now() + chromeStartupTimeout;
const chromeOutputLimit = 4096;
const captureChromeOutput = (stream) => {
  let captured = '';
  stream?.setEncoding('utf8');
  stream?.on('data', (chunk) => { captured = (captured + chunk).slice(-chromeOutputLimit); });
  return () => captured;
};
const chromeStdout = captureChromeOutput(chrome.stdout);
const chromeStderr = captureChromeOutput(chrome.stderr);
let chromeSpawnError;
let chromeExit;
chrome.on('error', (error) => { chromeSpawnError = error; });
chrome.on('exit', (code, signal) => { chromeExit = { code, signal }; });
const chromeDiagnostics = () => ({
  stdout: chromeStdout(),
  stderr: chromeStderr(),
  spawnError: chromeSpawnError?.message,
  exit: chromeExit,
});
const chromeDiagnosticText = () => JSON.stringify(chromeDiagnostics());
const pending = new Map();
const exceptions = [];
const checkpoints = [];
const behavioralFailures = [];
let ws, sequence = 0, stage = '启动 Chromium';

async function waitForChromePort() {
  let activePortProblem;
  while (Date.now() < chromeStartupDeadline) {
    if (chromeSpawnError) {
      throw new Error(`Chromium 启动错误：${chromeSpawnError.message}；诊断=${chromeDiagnosticText()}`);
    }
    if (chromeExit) {
      throw new Error(`Chromium 在 CDP 就绪前退出（code=${chromeExit.code}, signal=${chromeExit.signal}）；诊断=${chromeDiagnosticText()}`);
    }
    try {
      const contents = fs.readFileSync(activePortFile, 'utf8');
      const portText = contents.split(/\r?\n/, 1)[0].trim();
      const actualPort = Number(portText);
      if (Number.isInteger(actualPort) && actualPort > 0 && actualPort <= 65535) return actualPort;
      activePortProblem = `DevToolsActivePort 首行不是有效端口：${JSON.stringify(portText)}`;
    } catch (error) {
      if (error.code !== 'ENOENT') activePortProblem = `读取 DevToolsActivePort 失败：${error.message}`;
    }
    await delay(Math.min(100, Math.max(1, chromeStartupDeadline - Date.now())));
  }
  throw new Error(`等待 Chromium CDP 启动超时（${chromeStartupTimeout}ms，文件=${activePortFile}${activePortProblem ? `，${activePortProblem}` : ''}）；诊断=${chromeDiagnosticText()}`);
}

async function waitForChromePage(port) {
  let lastError;
  const endpoint = `http://127.0.0.1:${port}/json/list`;
  while (Date.now() < chromeStartupDeadline) {
    if (chromeSpawnError) {
      throw new Error(`Chromium 启动错误：${chromeSpawnError.message}；诊断=${chromeDiagnosticText()}`);
    }
    if (chromeExit) {
      throw new Error(`Chromium 在 CDP page target 就绪前退出（code=${chromeExit.code}, signal=${chromeExit.signal}）；诊断=${chromeDiagnosticText()}`);
    }
    try {
      const remaining = Math.max(1, chromeStartupDeadline - Date.now());
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(Math.min(1000, remaining)) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const tabs = await response.json();
      const page = tabs.find((tab) => tab.type === 'page');
      if (page) return page;
      lastError = 'CDP 尚未报告 page target';
    } catch (error) {
      lastError = error.message;
    }
    await delay(Math.min(100, Math.max(1, chromeStartupDeadline - Date.now())));
  }
  throw new Error(`Chromium CDP 端口 ${port} 在 ${chromeStartupTimeout}ms 内未提供 page target${lastError ? `（最后错误：${lastError}）` : ''}；诊断=${chromeDiagnosticText()}`);
}

async function connectToChrome(url) {
  const connectionError = (reason) => new Error(`Chromium CDP WebSocket 启动失败（${url}）：${reason}；诊断=${chromeDiagnosticText()}`);
  const remaining = chromeStartupDeadline - Date.now();
  if (remaining <= 0) throw connectionError(`启动总时限已到（${chromeStartupTimeout}ms）`);
  try {
    ws = new WebSocket(url);
  } catch (error) {
    throw connectionError(error.message);
  }
  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback(value);
    };
    const timer = setTimeout(() => finish(reject, connectionError(`启动总时限已到（${chromeStartupTimeout}ms）`)), remaining);
    ws.onopen = () => finish(resolve);
    ws.onerror = (event) => finish(reject, connectionError(event.message || event.error?.message || '收到 WebSocket error 事件'));
    ws.onclose = (event) => finish(reject, connectionError(`连接打开前关闭（code=${event.code}${event.reason ? `, reason=${event.reason}` : ''}）`));
  });
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP ${method} 超时（${timeout}ms）`));
    }, timeout);
    pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
    try { ws.send(JSON.stringify({ id, method, params })); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function waitFor(expression, description, maxWait = timeout) {
  const until = Date.now() + maxWait;
  let last;
  while (Date.now() < until) {
    last = await evaluate(expression);
    if (last) return last;
    await delay(40);
  }
  throw new Error(`等待超时：${description}；最后值=${JSON.stringify(last)}`);
}

function check(name, details) {
  checkpoints.push({ name, details });
  console.log(`✓ ${name}`);
}

function expect(condition, name, details = {}) {
  if (condition) return true;
  const failure = { name, details };
  behavioralFailures.push(failure);
  console.error(`✗ ${name}: ${JSON.stringify(details)}`);
  return false;
}

const virtualKeys = { ' ': 32, Tab: 9, Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
async function press(key, modifiers = 0) {
  const code = key === ' ' ? 'Space' : key;
  const keyCode = virtualKeys[key] ?? 0;
  const text = key === ' ' ? ' ' : key === 'Enter' ? '\r' : undefined;
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, modifiers,
    ...(keyCode ? { windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode } : {}),
    ...(text ? { text, unmodifiedText: text } : {}),
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, modifiers,
    ...(keyCode ? { windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode } : {}),
  });
}

async function focus(selector) {
  const ok = await evaluate(`(() => {const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.focus({preventScroll:true});return document.activeElement===e;})()`);
  assert.equal(ok, true, `目标不存在或不可聚焦：${selector}`);
}

// scrub 的 input 只标记待绘制；等播放器在 rAF 中画完再读播放状态和像素。
const previewAfterPaint = `(async () => {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return {frame:document.querySelector('#scrub').valueAsNumber,
    paused:document.querySelector('#btn-play').getAttribute('aria-label')==='播放'};
})()`;

async function pausePreviewAt(frame) {
  await evaluate(`(() => {
    const scrub=document.querySelector('#scrub');
    scrub.valueAsNumber=${frame};
    scrub.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  return waitFor(`${previewAfterPaint}.then(s=>s.paused&&s.frame===${frame}&&s)`, `预览暂停在帧索引 ${frame}`);
}

async function capture(name) {
  const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(output, name), Buffer.from(screenshot.data, 'base64'));
}

async function layoutSnapshot() {
  return evaluate(`(() => {
    const bad=[...document.querySelectorAll('body *')].map(e=>({e,r:e.getBoundingClientRect()}))
      .filter(({e,r})=>r.width>0&&r.height>0&&(r.left < -1 || r.right > innerWidth+1))
      .slice(0,12).map(({e,r})=>({tag:e.tagName,id:e.id,cls:String(e.className).slice(0,90),left:Math.round(r.left),right:Math.round(r.right),width:Math.round(r.width)}));
    return {width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,offenders:bad};
  })()`);
}

async function reportSnapshot() {
  try {
    return await evaluate(`({url:location.href,title:document.title,viewport:[innerWidth,innerHeight],scrollY,
      documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,
      active:document.activeElement?.outerHTML?.slice(0,220),modalOpen:!document.querySelector('#modal')?.classList.contains('hidden'),
      effect:document.querySelector('#fx-eyebrow .mono')?.textContent,motion:document.querySelector('#btn-motion')?.getAttribute('aria-pressed'),
      rows:window.__fxList?.rows?.length,visible:window.__fxList?.vis?.length})`);
  } catch (error) { return { snapshotError: error.message }; }
}

try {
  let page;
  const port = await waitForChromePort();
  page = await waitForChromePage(port);
  assert.ok(page.webSocketDebuggerUrl, `Chromium CDP page target 缺少 WebSocket 地址（端口=${port}）`);
  await connectToChrome(page.webSocketDebuggerUrl);
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const task = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) task.reject(new Error(JSON.stringify(message.error)));
      else task.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

  const url = new URL(baseURL);
  url.searchParams.set('debug', '1');
  stage = '页面初始化';
  await send('Page.navigate', { url: url.href });
  await waitFor(`Boolean(window.__fxList && __fxList.rows.length === ${effectCount} && document.querySelectorAll('#list .card').length === ${effectCount})`, '页面列表与源码 registry 数量一致');
  await evaluate(`window.__uxCompareLastFrame = (r) => {
    const ready=!!r.sheet&&!r.rebuilding&&r.sheetDone>=r.sheetTotal;
    if(!ready){
      if(!r.canvas.width||!r.canvas.height)return {ready:false,frame:r.frame,blank:true,alpha:0,emptyCanvas:true};
      const actual=r.ctx.getImageData(0,0,r.canvas.width,r.canvas.height).data;
      let alpha=0;for(let i=3;i<actual.length;i+=4)alpha+=actual[i];
      if(!r.poster||!r.inst)return {ready:false,frame:r.frame,blank:alpha===0,alpha,source:r.poster?'poster-without-instance':'cleared'};
      const last=r.inst.frames-1, frame=r.inst.snapshot(last), roundtrip=document.createElement('canvas');
      roundtrip.width=frame.w;roundtrip.height=frame.h;
      const rc=roundtrip.getContext('2d');rc.putImageData(new ImageData(frame.data,frame.w,frame.h),0,0);
      const expected=rc.getImageData(0,0,frame.w,frame.h).data;
      let diff=(frame.w===r.canvas.width&&frame.h===r.canvas.height)?0:Math.max(actual.length,expected.length);
      if(!diff)for(let i=0;i<actual.length;i++)if(actual[i]!==expected[i])diff++;
      roundtrip.width=roundtrip.height=0;
      return {ready:false,frame:r.frame,last,posterFrame:r.posterFrame,source:'instance-last-poster',diff,alpha,blank:alpha===0};
    }
    const frameWidth=r.sheet.width/r.sheetTotal,last=r.sheetTotal-1;
    if(frameWidth!==r.canvas.width||r.sheet.height!==r.canvas.height)return {ready:true,dimensionMismatch:[frameWidth,r.sheet.height,r.canvas.width,r.canvas.height],frame:r.frame,last};
    const expected=r.sheet.getContext('2d').getImageData(last*frameWidth,0,frameWidth,r.sheet.height).data;
    const actual=r.ctx.getImageData(0,0,r.canvas.width,r.canvas.height).data;
    let diff=0,alpha=0;for(let i=0;i<actual.length;i++){if(actual[i]!==expected[i])diff++;if(i%4===3)alpha+=actual[i];}
    return {ready:true,frame:r.frame,last,diff,alpha,blank:alpha===0};
  }`);
  const pixelCheck = (id) => evaluate(`(() => {const r=__fxList.byId.get(${JSON.stringify(id)});return r?{id:r.def.id,...window.__uxCompareLastFrame(r)}:{missing:true}})()`);

  stage = '分类键盘焦点';
  await evaluate(`document.querySelector('.brand').focus({preventScroll:true})`);
  for (let i = 0; i < 4; i++) await press('Tab');
  assert.equal(await evaluate(`document.activeElement?.matches('#cat-bar button[data-cat]')`), true,
    '从品牌按 Tab 应能进入分类按钮');
  await press('Tab');
  const categoryId = await evaluate(`document.activeElement?.matches('#cat-bar button[data-cat]') ? document.activeElement.dataset.cat : ''`);
  assert.ok(categoryId && categoryId !== 'all', `Tab 未到达具体分类：${categoryId}`);
  await press('Enter');
  const categoryFocus = await evaluate(`({selected:document.querySelector('#cat-bar button[aria-pressed="true"]')?.dataset.cat, focused:document.activeElement?.dataset.cat})`);
  assert.deepEqual(categoryFocus, { selected: categoryId, focused: categoryId }, '激活分类后焦点应留在重建后的选中分类按钮');
  await focus('#cat-bar button[data-cat="all"]');
  await press('Enter');
  await waitFor(`document.querySelectorAll('#list .card').length === ${effectCount}`, '恢复全库列表');
  check('分类可经键盘聚焦、激活且重建后保留焦点', categoryFocus);

  stage = '离屏卡片首次进入视口';
  const initialThumb = await evaluate(`(() => {
    const r = __fxList.byId.get('exp.116');
    const size = [r.canvas.width, r.canvas.height];
    const lazy = !r.inst && !r.image && !r.sheet;
    r.el.scrollIntoView({block:'center'});
    return {size, lazy};
  })()`);
  assert.ok(initialThumb.lazy, '离屏卡应只预留画布尺寸，不提前创建特效和像素缓冲');
  await waitFor(`__fxList.byId.get('exp.116').poster`, '滚动停止后生成首张海报');
  const renderedSize = await evaluate(`(() => {
    const {canvas} = __fxList.byId.get('exp.116');
    return [canvas.width, canvas.height];
  })()`);
  assert.deepEqual(initialThumb.size, renderedSize, '卡片首张海报不应修改画布固有尺寸，导致网格重排');
  check(stage, initialThumb);

  stage = '320/390/768/1440 多视口布局';
  const viewports = [];
  for (const width of [320, 390, 768, 1440]) {
    const mobile = width <= 390;
    await send('Emulation.setDeviceMetricsOverride', {
      width, height: mobile ? 844 : 1000, deviceScaleFactor: 1, mobile,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 1 });
    await waitFor(`innerWidth === ${width}`, `${width}px viewport`);
    await evaluate('scrollTo(0,0)');
    await delay(100);
    const layout = await layoutSnapshot();
    assert.ok(layout.documentWidth <= width && layout.bodyWidth <= width,
      `${width}px 页面横向溢出：${JSON.stringify(layout)}`);
    const cards = await evaluate(`(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const first = rect('#list .card'), second = document.querySelectorAll('#list .card')[1].getBoundingClientRect();
      return {
        covered: rect('.card-fav').top < rect('.card-thumb canvas').bottom,
        clipped: [...document.querySelectorAll('.card-name, .card-sub, .card-details')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.closest('.card').dataset.id),
        sidebar: rect('#cat-bar').right <= first.left,
        twoColumns: first.top === second.top && document.querySelectorAll('#list .card')[2].getBoundingClientRect().top > second.top,
      };
    })()`);
    assert.equal(cards.covered, false, `${width}px 收藏按钮不遮挡缩略图`);
    assert.deepEqual(cards.clipped, [], `${width}px 卡片名称、ID、帧数与色样不截断`);
    assert.equal(cards.sidebar, width > 960, `${width}px 分类导航位置`);
    if (mobile) assert.ok(cards.twoColumns, `${width}px 手机应保留双列`);
    viewports.push(layout);
    await capture(`viewport-${width}.png`);
  }
  check('320/390/768/1440px 页面与 body 均无横溢', viewports);

  stage = '390px canvas 触屏拖动滚动';
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await evaluate('scrollTo(0,0)');
  await delay(150);
  const touchStart = await evaluate(`(() => {const r=document.querySelector('#list .card canvas').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  assert.ok(touchStart.y > 0 && touchStart.y < 844, `首卡 canvas 不在触屏视口：${JSON.stringify(touchStart)}`);
  const scrollBefore = await evaluate('scrollY');
  const touch = (type, y) => send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x: touchStart.x, y, radiusX: 2, radiusY: 2, force: 1 }],
  });
  await touch('touchStart', touchStart.y);
  for (const delta of [25, 65, 110, 155, 195]) await touch('touchMove', touchStart.y - delta);
  await touch('touchEnd', touchStart.y - 195);
  await waitFor(`scrollY > ${scrollBefore + 35}`, '从卡片 canvas 向上触摸拖动应滚动页面', 5000);
  assert.equal(await evaluate(`document.querySelector('#modal').classList.contains('hidden')`), true,
    '滚动手势不得误开卡片');
  const touchScroll = await evaluate(`({before:${scrollBefore},after:scrollY,overflow:document.documentElement.scrollWidth})`);
  check('390px canvas 上的真实触摸拖动滚动页面且不误开卡片', touchScroll);

  stage = '移动端弹窗焦点陷阱/恢复';
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const targetSelector = `#list .card[data-id=${JSON.stringify(restEffect.id)}]`;
  await evaluate(`document.querySelector(${JSON.stringify(targetSelector)}).scrollIntoView({block:'center'})`);
  await waitFor(`__fxList.byId.get(${JSON.stringify(restEffect.id)})?.anim === true`, '单次特效卡片滚入视口');
  await focus(targetSelector);
  await evaluate(`window.__uxReturnCard=document.activeElement; true`);
  await press('Enter');
  await waitFor(`!document.querySelector('#modal').classList.contains('hidden')`, '键盘打开单次特效');
  const modalLayout = await layoutSnapshot();
  assert.ok(modalLayout.documentWidth <= 390 && modalLayout.bodyWidth <= 390,
    `390px 弹窗横溢：${JSON.stringify(modalLayout)}`);
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-close', '打开弹窗后焦点进入关闭按钮');
  const sheetBody = await evaluate(`(() => {const b=document.querySelector('#modal .sheet-body'),r=document.querySelector('#canvas-wrap').getBoundingClientRect();return {scrollHeight:b.scrollHeight,clientHeight:b.clientHeight,scrollTop:b.scrollTop,viewport:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},touchAction:getComputedStyle(document.querySelector('#canvas-wrap')).touchAction}})()`);
  assert.ok(sheetBody.scrollHeight > sheetBody.clientHeight + 60, `移动端弹窗内容应可纵向滚动：${JSON.stringify(sheetBody)}`);
  assert.ok(['pan-y', 'pan-y pinch-zoom'].includes(sheetBody.touchAction), `移动端预览区应保留纵向原生触摸滚动：${JSON.stringify(sheetBody)}`);
  const canvasTouchStart = {
    x: Math.round((sheetBody.viewport.left + sheetBody.viewport.right) / 2),
    y: Math.round(sheetBody.viewport.top + (sheetBody.viewport.bottom - sheetBody.viewport.top) * 0.72),
  };
  assert.ok(canvasTouchStart.y < 844 && canvasTouchStart.y > sheetBody.viewport.top,
    `弹窗 canvas 触摸起点不在视口内：${JSON.stringify({ sheetBody, canvasTouchStart })}`);
  const dialogTouch = (type, y) => send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ id: 2, x: canvasTouchStart.x, y, radiusX: 3, radiusY: 3, force: 1 }],
  });
  const beforeDrag = await pausePreviewAt(Math.min(3, restEffect.frames - 1));
  await waitFor(`document.querySelector('#sheet').getAttribute('aria-disabled')==='false'`, '移动端胶片绘制完成');
  const alignment = await evaluate(`(() => {
    const film = document.querySelector('#sheet').getBoundingClientRect();
    const cursor = document.querySelector('#sheet-cursor').getBoundingClientRect();
    const marker = document.querySelector('#sheet-ruler .current').getBoundingClientRect();
    return Math.max(Math.abs(cursor.left - film.left - __fxPlayer.frame * film.width / __fxPlayer.inst.total),
      Math.abs(cursor.left - marker.left), Math.abs(cursor.width - marker.width));
  })()`);
  assert.ok(alignment <= 1, `胶片游标应与当前帧对齐，实测偏移 ${alignment}px`);
  await dialogTouch('touchStart', canvasTouchStart.y);
  for (const delta of [30, 65, 100, 135, 170]) await dialogTouch('touchMove', canvasTouchStart.y - delta);
  await dialogTouch('touchEnd', canvasTouchStart.y - 170);
  await waitFor(`document.querySelector('#modal .sheet-body').scrollTop > 25`, '弹窗 canvas 上的纵向触摸应滚动 sheet-body', 5000);
  const dialogTouchScroll = await evaluate(`({scrollTop:document.querySelector('#modal .sheet-body').scrollTop, modalOpen:!document.querySelector('#modal').classList.contains('hidden')})`);
  assert.equal(dialogTouchScroll.modalOpen, true, '弹窗 canvas 的纵向滑动不应关闭预览');
  dialogTouchScroll.before = beforeDrag;
  dialogTouchScroll.after = await evaluate(previewAfterPaint);
  expect(dialogTouchScroll.after.paused && dialogTouchScroll.after.frame === beforeDrag.frame,
    '单次特效 canvas 纵向触滚后应保持暂停且帧位置不变', dialogTouchScroll);
  await capture('mobile-modal-canvas-touch-scroll.png');
  const tabbableInfo = await evaluate(`(() => {
    const modal=document.querySelector('#modal');
    const candidates=[...modal.querySelectorAll('button,input,select,textarea,summary,a[href],[contenteditable="true"],[tabindex]')];
    const isTabbableCandidate=(e)=>{
      if(e.disabled||e.matches(':disabled')||e.tabIndex<0||e.hidden||e.hasAttribute('hidden'))return false;
      if(e.getAttribute('aria-disabled')==='true')return false;
      for(let p=e;p&&p!==modal.parentElement;p=p.parentElement){
        if(p.hidden||p.hasAttribute('hidden')||p.inert||p.hasAttribute('inert')||p.getAttribute('aria-hidden')==='true'||p.getAttribute('aria-disabled')==='true')return false;
        const style=getComputedStyle(p);if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse')return false;
        if(p.tagName==='DETAILS'&&!p.open&&!(p===e.parentElement&&e.tagName==='SUMMARY'))return false;
      }
      return e.getClientRects().length>0;
    };
    const eligible=candidates.filter(isTabbableCandidate);
    const previous=document.activeElement, confirmed=[];
    for(const candidate of eligible){candidate.focus({preventScroll:true});if(document.activeElement===candidate)confirmed.push(candidate);}
    previous?.focus?.({preventScroll:true});
    window.__uxModalTabbables=confirmed;
    window.__uxModalFirst=confirmed[0]||null;
    window.__uxModalLast=confirmed.at(-1)||null;
    const label=e=>e?.id||e?.getAttribute('aria-label')||e?.tagName.toLowerCase();
    return {eligible:eligible.map(label),confirmed:confirmed.map(label),count:confirmed.length,
      excludedClosedDetails:candidates.filter(e=>{for(let p=e.parentElement;p&&p!==modal.parentElement;p=p.parentElement)if(p.tagName==='DETAILS'&&!p.open)return !(e.tagName==='SUMMARY'&&e.parentElement===p);return false}).map(label),
      activeRestored:document.activeElement===previous};
  })()`);
  assert.ok(tabbableInfo.count > 2, `弹窗可验证 tabbable 序列不足：${JSON.stringify(tabbableInfo)}`);
  assert.equal(tabbableInfo.activeRestored, true, `焦点探测应无滚动并恢复原焦点：${JSON.stringify(tabbableInfo)}`);
  await evaluate(`window.__uxTabTrace=[];window.addEventListener('keydown',e=>{if(e.key==='Tab')window.__uxTabTrace.push({shift:e.shiftKey,code:e.code,defaultPrevented:e.defaultPrevented,active:document.activeElement?.id||document.activeElement?.tagName})})`);
  await focus('#btn-close');
  await evaluate('window.__uxModalFirst.focus({preventScroll:true});true');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', modifiers: 8, windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', modifiers: 8, windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  const shiftWrap = await evaluate(`({wrapped:document.activeElement===window.__uxModalLast,active:document.activeElement?.id||document.activeElement?.tagName,first:window.__uxModalFirst?.id||window.__uxModalFirst?.tagName,last:window.__uxModalLast?.id||window.__uxModalLast?.getAttribute('aria-label')||window.__uxModalLast?.tagName,trace:window.__uxTabTrace})`);
  expect(shiftWrap.wrapped, '弹窗首焦点 Shift+Tab 应绕至实际可聚焦末项', shiftWrap);
  await evaluate('document.body.tabIndex=-1;document.body.focus();true');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  const focusReentry = await evaluate(`({focusedFirst:document.activeElement===window.__uxModalFirst,active:document.activeElement?.id||document.activeElement?.tagName})`);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  expect(focusReentry.focusedFirst, '焦点从弹窗外进入时 Tab 应被约束到首项', focusReentry);
  await evaluate('window.__uxModalLast.focus({preventScroll:true});true');
  await press('Tab');
  const forwardWrap = await evaluate(`({wrapped:document.activeElement===window.__uxModalFirst,active:document.activeElement?.id||document.activeElement?.tagName})`);
  expect(forwardWrap.wrapped, '弹窗最后一个实际 tabbable 项 Tab 应绕回首项', forwardWrap);
  await capture('mobile-modal-focus-trap.png');
  await press('Escape');
  await waitFor(`document.querySelector('#modal').classList.contains('hidden')`, 'Escape 关闭预览');
  assert.equal(await evaluate('document.activeElement === window.__uxReturnCard'), true, '关闭后恢复焦点到原卡片');
  check('390px modal canvas 纵向触滚、真实 tabbable 焦点陷阱、关闭和 return-focus', {
    modalLayout, sheetBody, dialogTouchScroll, tabbableInfo, shiftWrap, focusReentry, forwardWrap, returned: true, effectId: restEffect.id,
  });

  stage = 'mobile canvas pointermove 交互';
  const pointerSelector = `#list .card[data-id=${JSON.stringify(pointerEffect.id)}]`;
  await evaluate(`document.querySelector(${JSON.stringify(pointerSelector)}).scrollIntoView({block:'center'})`);
  await focus(pointerSelector);
  await press('Enter');
  await waitFor(`document.querySelector('#fx-eyebrow .mono')?.textContent===${JSON.stringify(pointerEffect.id)}`, '打开声明 pointer interaction 的特效');
  await evaluate(`document.querySelector('#modal .sheet-body').scrollTop=0; true`);
  const pointerCanvas = await evaluate(`(() => {const r=document.querySelector('#canvas-wrap').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,hint:document.querySelector('#hint').textContent}})()`);
  assert.ok(pointerCanvas.hint, `交互特效未呈现交互提示：${JSON.stringify(pointerCanvas)}`);
  const playerState = await evaluate(`document.querySelector('#btn-play').getAttribute('aria-label')`);
  if (playerState === '暂停') { await focus('#btn-play'); await press('Enter'); }
  await waitFor(`document.querySelector('#btn-play').getAttribute('aria-label')==='播放'`, '暂停交互预览以隔离鼠标瞄准变化');
  await focus('#scrub');
  for (let i = 0; i < 5; i++) await press('ArrowRight');
  await delay(120);
  const pointY = Math.round((pointerCanvas.top + pointerCanvas.bottom) / 2);
  const sendPointerMove = (x) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x), y: pointY, buttons: 0 });
  const previewHash = () => evaluate(`(() => {const c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(let i=0;i<d.length;i++)h=Math.imul(h^d[i],16777619);return h>>>0})()`);
  await sendPointerMove(pointerCanvas.left + (pointerCanvas.right - pointerCanvas.left) * 0.25);
  await delay(100);
  const leftAimHash = await previewHash();
  await sendPointerMove(pointerCanvas.left + (pointerCanvas.right - pointerCanvas.left) * 0.75);
  await delay(100);
  const rightAimHash = await previewHash();
  assert.notEqual(leftAimHash, rightAimHash,
    `mobile modal canvas pointermove 应改变 interactive effect 画面：${JSON.stringify({ id: pointerEffect.id, leftAimHash, rightAimHash, pointerCanvas })}`);
  await capture('mobile-modal-pointermove-interaction.png');
  check('390px modal canvas pointermove 仍改变交互特效画面', { id: pointerEffect.id, leftAimHash, rightAimHash, pointerCanvas });

  stage = '停止/减少动态的原始末帧像素';
  await press('Escape');
  await waitFor(`document.querySelector('#modal').classList.contains('hidden')`, '关闭交互预览后恢复列表');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await evaluate(`document.querySelector(${JSON.stringify(targetSelector)}).scrollIntoView({block:'center'})`);
  await waitFor(`(() => {const r=__fxList.byId.get(${JSON.stringify(restEffect.id)});return !!r?.anim&&!!r.sheet&&!r.rebuilding&&r.sheetDone>=r.sheetTotal&&r.rest>0})()`, '单次特效完整精灵表进入播放', timeout);
  const waitForNaturalRest = `(() => {const r=__fxList.byId.get(${JSON.stringify(restEffect.id)});return !!r&&r.holdUntil>performance.now()})()`;
  await waitFor(waitForNaturalRest, '单次特效自然进入 rest 窗口', timeout);
  const naturalRest = await evaluate(`(() => {const r=__fxList.byId.get(${JSON.stringify(restEffect.id)});return {id:r.def.id,now:performance.now(),holdUntil:r.holdUntil,frame:r.frame,last:r.sheetTotal-1,rest:r.rest,visible:r.anim,picked:r.picked}})()`);
  expect(naturalRest.holdUntil > naturalRest.now, '目标处于自然 rest 窗口', naturalRest);
  expect(naturalRest.frame === naturalRest.last, '自然 rest 必须停在原始最后一帧', naturalRest);
  const naturalPixels = await pixelCheck(restEffect.id);
  expect(naturalPixels.ready === true, '自然 rest 时有完整精灵表', naturalPixels);
  expect(naturalPixels.frame === naturalPixels.last, '自然 rest 画布帧号为原始末帧', naturalPixels);
  expect(naturalPixels.diff === 0, '自然 rest 画布像素等于原始末帧（透明末帧允许）', naturalPixels);

  const staticPixelSnapshot = () => evaluate(`(() => {
    const rows=__fxList.rows.filter(r=>r.anim);
    return {visible:rows.length,playing:__fxList.vis.length,picked:__fxList.rows.filter(r=>r.picked).length,
      results:rows.map(r=>({id:r.def.id,...window.__uxCompareLastFrame(r)}))};
  })()`);
  const assertStaticLastFrame = async (label) => {
    const result = await staticPixelSnapshot();
    expect(result.playing === 0, `${label}: 列表停止播放`, { playing: result.playing });
    expect(result.picked === 0, `${label}: 所有卡片取消 picked`, { picked: result.picked });
    for (const row of result.results) {
      if (row.ready) {
        expect(row.frame === row.last, `${label}: ${row.id} 停在精灵表真实最后一帧`, row);
        expect(row.diff === 0, `${label}: ${row.id} 静态像素等于原始末帧`, row);
      } else {
        const validSource = row.emptyCanvas || row.source === 'cleared' || row.source === 'instance-last-poster';
        expect(validSource, `${label}: ${row.id} 未建表状态来源可验证`, row);
        if (row.source === 'instance-last-poster') {
          expect(row.posterFrame === row.last, `${label}: ${row.id} idle 海报帧索引是原始末帧`, row);
          expect(row.diff === 0, `${label}: ${row.id} idle 海报等于实例真实末帧`, row);
        }
        else expect(row.blank === true, `${label}: ${row.id} 无可验证实例时为空白`, row);
      }
    }
    return result;
  };

  await focus('#btn-motion');
  await press('Enter');
  await waitFor(`document.querySelector('#btn-motion').getAttribute('aria-pressed')==='false'`, '手动关闭列表动效');
  const manuallyFrozen = await assertStaticLastFrame('manual motion=false');
  const manualPixels = await pixelCheck(restEffect.id);
  expect(manualPixels.frame === manualPixels.last, 'manual motion=false 停在真正末帧', manualPixels);
  expect(manualPixels.diff === 0, 'manual motion=false 保留单次特效真正末帧像素', manualPixels);
  await capture('manual-motion-frozen.png');

  const beforeRestart = await evaluate(`(() => {const r=__fxList.byId.get(${JSON.stringify(restEffect.id)});return {frame:r.frame,lo0:r.lo0,last:r.sheetTotal-1,frameAt:r.frameAt,holdUntil:r.holdUntil}})()`);
  expect(beforeRestart.frame === beforeRestart.last, '静止后恢复前停在原始末帧', beforeRestart);
  await evaluate(`(() => {
    window.__uxRestartCapture=null; window.__uxRestartRendered=0; window.__uxRestarting=false;
    const row=__fxList.byId.get(${JSON.stringify(restEffect.id)}), inst=row.inst, render=inst.renderFrame;
    inst.renderFrame=function(...args){if(window.__uxRestarting)window.__uxRestartRendered++;return render.apply(this,args);};
    const restart=__fxList._restartRows;
    __fxList._restartRows=function(...args){
      window.__uxRestarting=true;
      try{
        const result=restart.apply(this,args), r=__fxList.byId.get(${JSON.stringify(restEffect.id)});
        window.__uxRestartCapture={frame:r.frame,lo0:r.lo0,frameAt:r.frameAt,holdUntil:r.holdUntil};
        return result;
      }finally{window.__uxRestarting=false;}
    };
  })()`);
  await focus('#btn-motion');
  await press('Enter');
  const restarted = await evaluate(`({...__uxRestartCapture,renderCallsDuringRestart:__uxRestartRendered})`);
  expect(restarted.frame === restarted.lo0, '恢复播放从播放范围首帧重启', restarted);
  expect(restarted.frameAt === 0, '恢复播放清空旧时钟并重锚', restarted);
  expect(restarted.holdUntil === 0, '恢复播放清空旧 rest 截止时间', restarted);
  expect(restarted.renderCallsDuringRestart === 0, '恢复列表不在重锚时同步渲染特效帧', restarted);
  await waitFor(`__fxList.byId.get(${JSON.stringify(restEffect.id)}).frameAt>0`, '恢复后建立新播放时钟', 5000);
  const afterRestart = await evaluate(`(() => {const r=__fxList.byId.get(${JSON.stringify(restEffect.id)});return {frame:r.frame,lo0:r.lo0,frameAt:r.frameAt,holdUntil:r.holdUntil}})()`);
  expect(afterRestart.holdUntil === 0, '恢复后不沿用旧 rest', afterRestart);

  stage = '系统减少动态末帧与恢复重锚';
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await waitFor('__fxList.reduceMotion===true', 'prefers-reduced-motion: reduce');
  const reducedFrozen = await assertStaticLastFrame('prefers-reduced-motion');
  const reducedNaturalPixels = await pixelCheck(restEffect.id);
  expect(reducedNaturalPixels.frame === reducedNaturalPixels.last, 'reduced-motion 停在真正末帧', reducedNaturalPixels);
  expect(reducedNaturalPixels.diff === 0, 'reduced-motion 保留原始末帧像素', reducedNaturalPixels);
  await capture('reduced-motion-frozen.png');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await waitFor('__fxList.reduceMotion===false', '恢复 no-preference');
  await waitFor(`__fxList.byId.get(${JSON.stringify(restEffect.id)}).frameAt>0`, '减少动态解除后建立新播放时钟', 5000);
  const afterReducedRestore = await evaluate(`(() => {const r=__fxList.byId.get(${JSON.stringify(restEffect.id)});return {frame:r.frame,lo0:r.lo0,frameAt:r.frameAt,holdUntil:r.holdUntil}})()`);
  expect(afterReducedRestore.holdUntil === 0, '减少动态解除后不沿用旧 rest', afterReducedRestore);
  check('自然 rest、手动关闭和 reduced-motion 均精确显示原始末帧；恢复重锚', {
    restEffect: restEffect.id, transparentOriginalLastFrame: testsTransparentLastFrame,
    naturalRest, naturalPixels, manuallyFrozen, manualPixels, beforeRestart, restarted, afterRestart, reducedFrozen, reducedNaturalPixels, afterReducedRestore,
  });

  stage = 'shield.hex 自动取景预览与导出 PNG 逐字节一致';
  await focus('#list .card[data-id="shield.hex"]');
  await press('Enter');
  try {
    await waitFor(`document.querySelector('#fx-eyebrow .mono')?.textContent==='shield.hex'`, '打开六边形护盾预览');
    await evaluate(`(() => {
      const repeat=document.querySelector('#adv-params input[type="range"][aria-label="重复"]');
      repeat.valueAsNumber=2;
      repeat.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    const { frame } = await pausePreviewAt(3);
    const png = await evaluate(`(async () => {
      const preview=document.querySelector('#preview'), {width:w,height:h}=preview;
      const frame=${frame}, cycleFrames=Number(document.querySelector('#scrub').max)+1;
      const pixels=preview.getContext('2d').getImageData(0,0,w,h).data;
      const alpha=data=>data.reduce((sum,v,i)=>i%4===3?sum+v:sum,0);

      // 仅截获下载动作，读取按钮实际生成的 blob；click 通常继承自 HTMLElement。
      async function readPNG(selector,indices) {
        const proto=HTMLAnchorElement.prototype, original=Object.getOwnPropertyDescriptor(proto,'click');
        let timer, download;
        try {
          download=await new Promise((resolve,reject)=>{
            timer=setTimeout(()=>reject(new Error(selector+' 未生成 PNG')),${Math.min(15000, timeout / 2)});
            proto.click=function(){
              const name=this.download;
              if(this.protocol!=='blob:'||!name.endsWith('.png')) return reject(new Error(selector+' 意外下载：'+name));
              fetch(this.href).then(r=>r.blob()).then(blob=>resolve({name,blob}),reject);
            };
            document.querySelector(selector).click();
          });
        } finally {
          clearTimeout(timer);
          if(original) Object.defineProperty(proto,'click',original);
          else delete proto.click;
        }
        const {name,blob}=download;
        if(blob.type!=='image/png'||!blob.size) throw new Error(name+' 无效 PNG：'+blob.type+' / '+blob.size);
        const bitmap=await createImageBitmap(blob), {width,height}=bitmap;
        const canvas=document.createElement('canvas');
        canvas.width=width; canvas.height=height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(bitmap,0,0);
        bitmap.close();
        const samples=indices.map(index=>{
          const data=ctx.getImageData(index*w,0,w,h).data;
          let diff=0;
          for(let i=0;i<pixels.length;i++) if(data[i]!==pixels[i]) diff++;
          return {index,alpha:alpha(data),diff};
        });
        return {name,bytes:blob.size,width,height,samples};
      }

      const sheet=await readPNG('#btn-export',[frame,frame+cycleFrames]);
      const single=await readPNG('#btn-export-frame',[0]);
      return {frame,cycleFrames,preview:{width:w,height:h,alpha:alpha(pixels)},sheet,single};
    })()`);
    const { preview, sheet, single, cycleFrames } = png;
    const valid = preview.width === 64 && preview.height === 64 && preview.alpha > 0
      && sheet.width === preview.width * cycleFrames * 2 && sheet.height === preview.height
      && single.width === preview.width && single.height === preview.height
      && [...sheet.samples, ...single.samples].every(sample => sample.alpha > 0 && sample.diff === 0);
    if (expect(valid, stage, png)) check(stage, png);
  } finally {
    await press('Escape');
    await waitFor(`document.querySelector('#modal').classList.contains('hidden')`, '导出检查后关闭预览');
  }

  stage = '最终页面错误和诊断报告';
  const finalLayout = await layoutSnapshot();
  assert.ok(finalLayout.documentWidth <= finalLayout.width && finalLayout.bodyWidth <= finalLayout.width,
    `最终横向溢出：${JSON.stringify(finalLayout)}`);
  assert.deepEqual(exceptions, [], `浏览器未捕获异常：${JSON.stringify(exceptions)}`);
  assert.deepEqual(behavioralFailures, [], `浏览器行为断言失败：${JSON.stringify(behavioralFailures)}`);
  await capture('final.png');
  stage = '独立 HTML 的 Worker 预览、调参、瞄准、导出、取消和降级';
  const offline = new URL('../effect-lab.html?debug=1', import.meta.url);
  await send('Page.navigate', { url: offline.href });
  await waitFor(`location.href === ${JSON.stringify(offline.href)} && Boolean(window.__fxPlayer)`, '双击离线版启动');
  const workers = await evaluate(`(${verifyRenderWorker.toString()})()`);
  assert.deepEqual(exceptions, [], '离线版不得出现未捕获异常');
  check(stage, workers);
  const report = {
    url: url.href, timeout, effectCountFromSourceRegistry: effectCount, restEffect: restEffect.id,
    viewports, touchScroll, modalLayout, checkpoints, finalLayout, exceptions, output,
    behavioralFailures,
  };
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ result: 'PASS', effects: effectCount, restEffect: restEffect.id, checkpoints: checkpoints.length, output }, null, 2));
} catch (error) {
  const failure = {
    failedAt: stage,
    error: error.stack || String(error),
    page: await reportSnapshot(),
    exceptions,
    behavioralFailures,
    chromeDiagnostics: chromeDiagnostics(),
    checkpoints,
    effectCountFromSourceRegistry: effectCount,
    restEffect: restEffect?.id,
    output,
  };
  try { await capture('failure.png'); } catch (screenshotError) { failure.screenshotError = screenshotError.message; }
  fs.writeFileSync(path.join(output, 'failure.json'), JSON.stringify(failure, null, 2));
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ result: 'FAIL', ...failure }, null, 2));
  console.error(JSON.stringify(failure, null, 2));
  process.exitCode = 1;
} finally {
  ws?.close();
  chrome.kill();
}
