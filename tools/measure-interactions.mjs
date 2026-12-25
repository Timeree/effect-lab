// 由 browser-stress.mjs --interactions 注入真实页面；用 Canvas 写入和浏览器时间戳衡量响应。
export async function measureInteractions() {
  const $ = selector => document.querySelector(selector);
  const now = () => performance.now();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const raf = () => new Promise(resolve => requestAnimationFrame(resolve));
  const round = x => +x.toFixed(1);
  const preview = $('#preview'), ctx = preview.getContext('2d'), scrub = $('#scrub');
  const paints = [], tasks = [];
  const put = ctx.putImageData;
  ctx.putImageData = function (...args) {
    put.apply(this, args);
    paints.push({ time: now(), size: preview.width });
  };
  const observer = new PerformanceObserver(list => tasks.push(...list.getEntries()));
  observer.observe({ type: 'longtask' });
  const set = (input, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const size = () => $('#quick-params input[aria-label="尺寸"]');
  const until = async test => {
    const start = now();
    while (!test()) {
      if (now() - start > 10000) throw Error('等待预览更新超时');
      await raf();
    }
  };
  async function sample(action, width) {
    await raf();
    const start = now(), gaps = [], dispatch = [], seen = new Set();
    let lastInput, writeIndex;
    let last = start, running = true;
    const tick = () => {
      if (!running) return;
      const t = now(); gaps.push(t - last); last = t;
      seen.add(scrub.valueAsNumber);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await action(fn => {
      writeIndex = paints.length;
      const t = lastInput = now(); fn(); dispatch.push(now() - t);
    });
    await raf();
    running = false;
    const end = now();
    await wait(60); // 长任务记录异步送达，仅统计与当前场景重叠的部分
    const writes = paints.filter(p => p.time >= start && p.time <= end && (!width || p.size === width));
    const slow = tasks.filter(t => t.startTime + t.duration > start && t.startTime < end);
    const lastPaint = dispatch.length > 1 ? writes.at(-1) : writes[0];
    return {
      ms: round(end - start), paints: writes.length, distinct: seen.size,
      firstPaintMs: writes.length ? round(writes[0].time - start) : null,
      afterLastInputMs: lastPaint && paints[writeIndex]?.time <= lastPaint.time ? round(lastPaint.time - lastInput) : null,
      inputs: dispatch.length, maxInputMs: round(Math.max(0, ...dispatch)),
      maxRafGapMs: round(Math.max(0, ...gaps)), gapsOver50: gaps.filter(d => d >= 50).length,
      longTasks: slow.length, maxTaskMs: Math.max(0, ...slow.map(t => t.duration)),
    };
  }
  try {
    const cold = await sample(async input => {
      input(() => __fxList.onOpen('exp.116'));
      await until(() => paints.length);
    });
    const playback = await sample(async input => {
      input(() => set(size(), 192));
      await wait(2200);
    }, 192);
    set(scrub, 5);
    await raf();
    const drag = async (slider, values) => sample(async input => {
      for (const value of values) {
        await raf();
        input(() => set(slider, value));
      }
      const n = paints.length;
      await until(() => paints.length > n && preview.width === 192 && !window.__fxPlayer?.waiting && !window.__fxPlayer?.dirty);
    });
    const resize = await drag(size(), Array.from({ length: 16 }, (_, i) => 72 + i * 8));
    $('#fold-more').open = true;
    const params = await drag($('#modal input[aria-label="湍流强度"]'), Array.from({ length: 24 }, (_, i) => (48 + 2 * i) / 100));
    const paused = await sample(() => wait(1600));
    const final = { size: preview.width, turb: __fxList.getParams('exp.116').turb,
      frame: scrub.valueAsNumber, paused: $('#btn-play').ariaLabel === '播放' };
    const paramsAtRest = __fxList.getParams('exp.116');
    const source = window.__fxPlayer?.inst ?? __fxSheet.inst;
    const ref = new source.constructor(source.def, paramsAtRest).snapshot(5);
    const refCtx = new OffscreenCanvas(ref.w, ref.h).getContext('2d');
    refCtx.putImageData(new ImageData(ref.data, ref.w, ref.h), 0, 0);
    const expected = refCtx.getImageData(0, 0, ref.w, ref.h).data;
    const actual = ctx.getImageData(0, 0, ref.w, ref.h).data;
    let previewDiff = 0;
    for (let i = 0; i < expected.length; i++) if (expected[i] !== actual[i]) previewDiff++;
    __fxList.onOpen('muzzle.ion');
    set(size(), 192);
    set(scrub, 3);
    await until(() => preview.width === 192 && $('#btn-play').ariaLabel === '播放');
    const r = preview.getBoundingClientRect();
    const aim = await sample(async input => {
      for (let i = 0; i < 32; i++) {
        await raf();
        input(() => preview.dispatchEvent(new PointerEvent('pointermove', { bubbles: true,
          clientX: r.left + r.width * (i + 1) / 34, clientY: r.top + r.height * 0.2 })));
      }
    });
    return { cold, playback, resize, params, paused, final, previewDiff, aim };
  } finally {
    observer.disconnect();
    ctx.putImageData = put;
  }
}
