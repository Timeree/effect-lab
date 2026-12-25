import { restoreSettings } from './worker-client.js';
import { renderSheetCanvas } from './exporter.js';

async function png(job) {
  if (!self.OffscreenCanvas?.prototype.convertToBlob) return self.postMessage({ unsupported: true });
  const inst = restoreSettings(job);
  let canvas;
  try {
    if (job.frame == null) {
      canvas = await renderSheetCanvas(inst, {
        onProgress: (progress, total) => self.postMessage({ progress, total }),
      });
    } else {
      const { w, h, data } = inst.renderFrameScaled(job.frame);
      canvas = new OffscreenCanvas(w, h);
      canvas.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    self.postMessage({ blob });
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
  }
}

export function serveRenderer() {
  let preview, generation;
  self.onmessage = async ({ data: job }) => {
    try {
      if (job.png) return await png(job);
      // 同一代帧共享实例的噪声缓存和浮点缓冲。只转移快照，不分离内部输出数组。
      if (generation !== job.gen || !preview) {
        preview = restoreSettings(job);
        generation = job.gen;
      }
      if (job.aim) Object.assign(preview.aim, job.aim);
      else preview.aim.active = false;
      const { data } = preview.snapshot(job.frame);
      self.postMessage({ pixels: data }, [data.buffer]);
    } catch (error) {
      self.postMessage({ error: error.message || String(error) });
    }
  };
}
