// 注入真实构建后的页面，核对后台取帧、取消、回退以及导出的实际 PNG。
export async function verifyRenderWorker() {
  const $ = selector => document.querySelector(selector);
  const p = __fxPlayer, raf = () => new Promise(resolve => requestAnimationFrame(resolve));
  const until = async (test, name) => {
    const start = performance.now();
    while (!test()) {
      if (performance.now() - start > 10000) throw Error(name + ' 等待超时');
      await raf();
    }
  };
  const expect = (ok, reason) => { if (!ok) throw Error(reason); };
  const equals = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const slider = (label, value) => {
    const input = $(`#modal input[type=range][aria-label="${label}"]`);
    input.valueAsNumber = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const seek = f => {
    $('#scrub').valueAsNumber = f;
    $('#scrub').dispatchEvent(new Event('input'));
  };
  const settled = () => !p.waiting && !p.dirty && !p.raf && !p.playing;
  const reference = () => new p.inst.constructor(p.inst.def, __fxList.getParams(p.inst.def.id));
  const NativeWorker = window.Worker;
  let created = 0, closed = 0, pixels = 0, encoded = 0;
  const proto = HTMLAnchorElement.prototype, click = Object.getOwnPropertyDescriptor(proto, 'click');
  const downloads = [];
  try {
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        created++;
        this.addEventListener('message', ({ data }) => {
          if (data.pixels) pixels++;
          if (data.blob) encoded++;
        });
      }
      terminate() { closed++; super.terminate(); }
    };
    proto.click = function () { downloads.push(fetch(this.href).then(r => r.blob())); };
    __fxList.onOpen('shield.hex');
    slider('尺寸', 128); slider('帧数', 8); slider('重复', 2); slider('导出放大', 2);
    seek(3);
    await until(() => settled() && p.cache.filter(Boolean).length === 8, '暂停预取');
    const ref = reference();
    expect(ref.fit > 1 && ref.fit === p.inst.fit && pixels === 8, '预取必须异步完成并复用正确取景');
    for (let f = 0; f < 8; f++) expect(equals(p.cache[f], ref.renderFrame(f).data), '预取像素差异：' + f);

    slider('尺寸', 160);
    await raf();
    expect(p.waiting, '首个尺寸变更应已发出异步请求');
    slider('尺寸', 176); slider('尺寸', 192);
    // 不等渲染完成就点导出，既不能用旧尺寸，也不能受导出后的编辑影响。
    const snap = reference();
    $('#btn-export-frame').click();
    slider('尺寸', 128); seek(5);
    await until(() => settled() && downloads.length === 1, '导出后继续编辑');
    expect(p.canvas.width === 128 && p.frame === 5 && equals(p.image.data, ref.snapshot(5).data), '迟到的画面覆盖了新配置');
    const bmp = await createImageBitmap(await downloads[0]);
    const expected = snap.renderFrameScaled(3);
    expect(bmp.width === 384 && bmp.height === 384 && encoded === 1, '单帧 PNG 没有使用最新的 Worker 快照');
    const canvas = new OffscreenCanvas(bmp.width, bmp.height), ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const actual = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    ctx.putImageData(new ImageData(expected.data, expected.w, expected.h), 0, 0);
    expect(equals(actual, ctx.getImageData(0, 0, bmp.width, bmp.height).data), 'Worker 单帧 PNG 像素不符');
    bmp.close();

    const abort = new AbortController(), progress = [];
    let cancelled;
    try {
      await __fxExportSheet(ref, { signal: abort.signal, onProgress(n) {
        progress.push(n);
        if (n === 2) abort.abort();
      } });
    } catch (e) { cancelled = e.name; }
    expect(cancelled === 'AbortError' && progress.join() === '1,2', '图集取消进度没有及时停止');
    slider('尺寸', 256);
    await raf();
    expect(p.waiting, '连续编辑时应有渲染请求');
    slider('帧数', 12); $('#btn-random').click();
    expect(p.inst.frames === 12 && $('#scrub').max === '11', '随机参数不得丢失排队中的时间轴范围变更');
    slider('尺寸', 224);
    await raf();
    expect(p.waiting, '切换前须有正在处理的请求');
    __fxList.onOpen('muzzle.ion');
    slider('尺寸', 128); seek(2);
    await until(settled, '切换特效');
    const neutral = reference().snapshot(2).data;
    expect(equals(p.image.data, neutral), '切换后显示了旧特效');
    const box = p.canvas.getBoundingClientRect();
    const point = x => p.wrap.dispatchEvent(new PointerEvent('pointermove', {
      clientX: box.left + box.width * x, clientY: box.top + box.height * 0.5,
    }));
    point(0.9); await raf(); point(0.1);
    await until(settled, '移动瞄准');
    const aimed = reference(); Object.assign(aimed.aim, p.inst.aim);
    expect(!equals(p.image.data, neutral) && equals(p.image.data, aimed.snapshot(2).data), '与最终落点不符');
    point(0.9); await raf(); p.wrap.dispatchEvent(new PointerEvent('pointerleave'));
    await until(() => settled() && !p.job, '离开瞄准');
    expect(equals(p.image.data, neutral), '瞄准结果污染静态帧');
    $('#btn-close').click();
    expect(created === closed && !p.job && !p.worker && !p.raf && downloads.length === 1, '关闭后遗留后台任务或下载');

    // 模拟浏览器禁止 Worker；预览和图集仍可用。
    window.Worker = class { constructor() { throw new DOMException('blocked', 'SecurityError'); } };
    __fxList.onOpen('shield.hex'); seek(4);
    await until(settled, '降级预览');
    expect(!p.worker && equals(p.image.data, reference().snapshot(4).data), '无 Worker 的预览不符');
    const result = await __fxExportSheet(ref);
    expect(result.w === ref.w * ref.total * ref.adv.scale && downloads.length === 2, '无 Worker 的导出失败');
    $('#btn-close').click();
    return { created, closed, pixels, encoded, cancelled, fallback: true };
  } finally {
    window.Worker = NativeWorker;
    if (click) Object.defineProperty(proto, 'click', click);
    else delete proto.click;
  }
}
