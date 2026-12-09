import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { nebulaHeat, voidRamp, polyPath, forkFrom, glowAlong, orbitMotes, eachOrbit } from '../_tools/index.js';

// GID-115 虚空裂隙：空间被撕开的暗色裂口，幽紫辉光、分叉触须与环绕虚空碎片，可无缝循环
export default defineEffect({
  id: 'exp.115',
  name: 'GID-115 虚空裂隙',
  category: 'experimental',
  desc: '空间被撕开的暗色裂口：幽紫辉光、分叉触须与环绕虚空碎片，可无缝循环',
  loop: true,
  fps: 16,
  frames: 14,
  params: { color: '#9d7fe0', core: '#f2eaff', accent: '#5b3aa8', haze: 0.7, shards: 10, branches: 4 },
  schema: [
    { key: 'color', label: '裂隙辉光', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '虚空色', type: 'color' },
    { key: 'haze', label: '雾气浓度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'shards', label: '碎片数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'branches', label: '触须数', type: 'int', min: 0, max: 8, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.shards = orbitMotes(c.fork('shards'), Math.max(0, Math.round(c.p.shards)), {
      rMin: 0.25, rMax: 0.85, sizeMin: 0.008, sizeMax: 0.024, wMin: 1, wMax: 3,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 37 + 11);
    const rng = c.rngAt(c.frame * 149 + 5);
    // 背景虚空雾：域扭曲云絮 + 虚空色带
    nebulaHeat(s, noise, t, { freq: 2.6, warp: 0.3, P: 2, cover: 0.52, contrast: 1.3, gain: clamp(p.haze, 0, 1), oct: 3 });
    s.emit(voidRamp(core), true, 0.8);
    // 裂口主线：垂直撕裂缝（每帧重新随机，端点钉住画面外）
    const sway = 0.06 * Math.sin(t * TAU);
    const main = polyPath(rng, sway, -0.88, -sway, 0.88, 16, 0.3, 0.3);
    // 暗色裂口本体（覆盖混合，画出"裂缝"）
    for (let j = 1; j < main.length; j++) {
      s.line(main[j - 1][0], main[j - 1][1], main[j][0], main[j][1], 0.075, '#05030c', 0.92, false);
    }
    // 裂口边缘辉光：外层幽光 + 亮芯
    for (let j = 1; j < main.length; j++) {
      s.line(main[j - 1][0], main[j - 1][1], main[j][0], main[j][1], 0.018, col, 0.75, true, 0.3, 0.6);
      s.line(main[j - 1][0], main[j - 1][1], main[j][0], main[j][1], 0.007, core, 0.9, true);
    }
    glowAlong(s, main, 2, 0.06, col, 0.28 + 0.1 * fr.next(), core);
    // 分叉触须：从裂缝随机伸出
    const nb = Math.round(clamp(p.branches, 0, 8));
    if (nb > 0) {
      for (const br of forkFrom(rng, main, nb, { lenMin: 0.12, lenMax: 0.3 })) {
        for (let j = 1; j < br.length; j++) {
          s.line(br[j - 1][0], br[j - 1][1], br[j][0], br[j][1], 0.012, mix(col, acc, 0.4), 0.6, true, 0.4, 0.6);
        }
      }
    }
    // 环绕虚空碎片：整数圈轨道 + 明灭星芒
    eachOrbit(c.shards, t, (m, x, y, ang, tw) => {
      const a = m.b * tw * (0.5 + 0.5 * fr.next());
      if (a <= 0.02) return;
      s.glow(x, y, m.size * 2.2, acc, a * 0.55, 2);
      s.glint(x, y, m.size * 2.6, core, a * 0.6, ang);
    });
    // 裂口呼吸辉光
    s.glow(sway, 0, 0.42, col, 0.12 + 0.06 * Math.sin(t * TAU * 2), 2);
    s.glow(sway, 0, 0.16, core, 0.16 + 0.08 * Math.sin(t * TAU * 2 + 1.3), 2.2);
  },
});
