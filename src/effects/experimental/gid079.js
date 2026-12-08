import { defineEffect, TAU, clamp, hash1, mod, smoothstep, mix } from '../../core/index.js';

// GID-079 全屏故障：错位色块 + 扫描撕裂 + RGB 通道错位，铺满整个画面
export default defineEffect({
  id: 'exp.079',
  name: 'GID-079 全屏故障',
  category: 'experimental',
  desc: '整屏数字故障：行块错位、色块闪烁、扫描线撕裂与红蓝通道偏移同时发作',
  loop: true,
  frames: 16,
  fps: 20,
  bleed: true,
  params: {
    color: '#54f2ff', accent: '#ff3d8b', core: '#ffffff',
    intensity: 0.7, rows: 14, split: 0.012, scan: 0.5,
  },
  schema: [
    { key: 'color', label: '故障主色', type: 'color' },
    { key: 'accent', label: '故障杂色', type: 'color' },
    { key: 'core', label: '高光色', type: 'color' },
    { key: 'intensity', label: '故障强度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'rows', label: '错位行数', type: 'int', min: 6, max: 24, step: 1 },
    { key: 'split', label: '通道错位', type: 'range', min: 0, max: 0.05, step: 0.001 },
    { key: 'scan', label: '扫描线强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), accent = c.color('accent'), core = c.color('core');
    const inten = clamp(Number(p.intensity), 0, 1);
    const rows = clamp(Math.round(p.rows), 6, 24);
    const split = clamp(Number(p.split), 0, 0.05);
    const scanK = clamp(Number(p.scan), 0, 1);
    const segN = 8;
    const segF = Math.floor(t * segN);
    const seg = mod(segF, segN);

    // 每一行的横向错位量（分段随机，逐段跳变）
    const rowH = 2 / rows;
    const off = new Array(rows);
    for (let r = 0; r < rows; r++) {
      const g = hash1(r * 131 + seg * 17, 733);
      const on = g > 0.42 ? 1 : 0.28;
      off[r] = (g - 0.5) * 2 * inten * 0.3 * on;
    }

    const z = Math.cos(t * TAU) * 1.7 + Math.sin(t * TAU * 2) * 0.6; // 首尾同值，循环无缝
    const scanPhase = t * TAU * 4;
    s.each((x, y, px, py) => {
      const row = clamp(Math.floor((y + 1) / rowH), 0, rows - 1);
      const u = x + off[row];
      // RGB 三通道采样位置错开，形成色边
      const nr = noise.n3(u * 2.6 + split * 2, y * 3.4, z + 0.7);
      const ng = noise.n3(u * 2.6, y * 3.4, z);
      const nb = noise.n3(u * 2.6 - split * 2, y * 3.4, z - 0.7);
      const scan = Math.pow(0.5 + 0.5 * Math.sin(y * TAU * 9 + scanPhase), 8);
      const grid = Math.pow(0.5 + 0.5 * Math.sin(u * TAU * 6 - t * TAU * 2), 12);
      const base = 0.05 + 0.18 * ng + scanK * 0.3 * scan + 0.1 * grid;
      const a = clamp(base * (0.75 + 0.7 * inten), 0, 0.9);
      // 亮度低的通道被色噪提升，形成像素级色斑
      const rr = col[0] * (0.35 + 1.0 * nr) + 0.06 * accent[0];
      const gg = col[1] * (0.35 + 1.0 * ng) + 0.04 * accent[1];
      const bb = col[2] * (0.35 + 1.0 * nb) + 0.06 * accent[2];
      s.addPx(px, py, rr, gg, bb, a);
      // 少量整行高亮撕裂
      const tear = hash1(row * 53 + seg * 7, 911);
      if (tear > 0.84) {
        const k = (tear - 0.84) * 3.2 * inten;
        s.addPx(px, py, core[0] * k, core[1] * k, core[2] * k, k * 0.55);
      }
    });

    // 跳动的错位色块
    const br = c.rngAt(seg * 311 + 77);
    const bn = 3 + Math.round(inten * 5);
    for (let k = 0; k < bn; k++) {
      const by = br.range(-0.92, 0.92);
      const bh = br.range(0.02, 0.13);
      const bw = br.range(0.25, 1.7);
      const bx = br.range(-0.85, 0.85);
      const c2 = k % 2 ? accent : core;
      s.rect(bx, by, bw, bh, c2, 0.05 + 0.2 * inten * (k % 3 ? 0.6 : 1), true);
    }

    // 两道扫过全屏的故障亮带（首尾都在画面外）
    for (let k = 0; k < 2; k++) {
      const ph = mod(t * 2 + k * 0.57, 1);
      const by = -1.25 + 2.5 * ph;
      const a = 0.25 + 0.35 * inten;
      s.rect(0, by, 2.4, 0.02 + 0.012 * inten, mix(core, col, 0.4), a, true);
      s.rect(0, by - 0.09, 2.4, 0.006, accent, a * 0.6, true);
    }

    // 全屏闪烁底色，让故障"通电"
    const flick = smoothstep(0.55, 1, Math.sin(t * TAU * 3) * 0.5 + 0.5) * 0.08 * inten;
    if (flick > 0.002) s.rect(0, 0, 2.2, 2.2, col, flick, true);
  },
});
