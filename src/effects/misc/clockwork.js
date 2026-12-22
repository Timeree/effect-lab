import { defineEffect, TAU, clamp, energyRamp } from '../../core/index.js';

// 擒纵机芯：黄铜齿轮反向啮合，轮轴按节拍闪动，偏心连杆在底部往复。
// 所有角速度都是整数圈，亮点与脉冲也用整数频率，首尾帧天然闭合。
export default defineEffect({
  id: 'misc.clockwork',
  name: '擒纵机芯',
  category: 'misc',
  desc: '像素机械机芯：反向啮合的黄铜齿轮、跳动轮轴与往复擒纵杆，按稳定节拍循环',
  loop: true,
  fps: 14,
  frames: 24,
  params: { metal: '#c88745', edge: '#ffe0a0', shadow: '#241b24', spark: '#8cecff', gears: 3, teeth: 11, tempo: 1, glow: 0.65 },
  schema: [
    { key: 'metal', label: '齿轮铜色', type: 'color' },
    { key: 'edge', label: '高光色', type: 'color' },
    { key: 'shadow', label: '机芯暗色', type: 'color' },
    { key: 'spark', label: '擒纵火花色', type: 'color' },
    { key: 'gears', label: '齿轮数量', type: 'int', min: 2, max: 4, step: 1 },
    { key: 'teeth', label: '每轮齿数', type: 'int', min: 8, max: 16, step: 1 },
    { key: 'tempo', label: '运转节拍', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'glow', label: '热辉强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.38, bloom: 0.14 },
  init(c) {
    const r = c.fork('clockwork');
    const layout = [
      { x: -0.3, y: -0.22, radius: 0.3, dir: 1 },
      { x: 0.29, y: -0.22, radius: 0.255, dir: -1 },
      { x: -0.01, y: 0.34, radius: 0.235, dir: 1 },
      { x: 0.55, y: 0.35, radius: 0.16, dir: -1 },
    ];
    const count = Math.max(2, Math.min(4, Math.round(c.p.gears)));
    c.phase = r.angle();
    c.gears = layout.slice(0, count).map((g, i) => ({
      ...g,
      phase: r.angle(),
      click: r.angle(),
      spokes: 4 + (i % 3),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const metal = c.color('metal'), edge = c.color('edge'), shadow = c.color('shadow'), spark = c.color('spark');
    const nTeeth = Math.max(8, Math.min(16, Math.round(p.teeth)));
    const tempo = Math.max(1, Math.min(3, Math.round(p.tempo)));
    const heat = clamp(p.glow, 0, 1);
    const time = t * TAU;
    const ramp = energyRamp(spark, edge, 0.2);

    // 后板只压住齿轮内部，给硬朗的像素齿与铜色轮辐留出清晰轮廓。
    s.disc(0, 0, 0.79, shadow, 0.22, 0.08, false);
    s.ring(0, 0, 0.79, 0.018, metal, 0.28, 0.2, false);

    for (let i = c.gears.length - 1; i >= 0; i--) {
      const g = c.gears[i];
      const rot = g.phase + time * tempo * g.dir;
      const beat = 0.58 + 0.42 * Math.sin(time * tempo * 2 + g.click);
      const click = Math.pow(Math.max(0, Math.sin(time * tempo * 2 + g.click)), 12);
      const R = g.radius;
      const toothR = R * 1.13;
      const toothHalf = Math.min(0.12, (TAU / nTeeth) * 0.27);

      // 深色轮身 + 轮辐：覆盖式实体和加色边缘分层，低分辨率也能读出机械结构。
      s.disc(g.x, g.y, R * 0.86, shadow, 0.82, 0.08, false);
      s.ring(g.x, g.y, R * 0.82, 0.045, metal, 0.72, 0.25, false);
      s.ring(g.x, g.y, R * 0.72, 0.014, edge, 0.4 + beat * 0.16, 0.45, true);

      for (let j = 0; j < nTeeth; j++) {
        const a = rot + (j / nTeeth) * TAU;
        const am = a - toothHalf, ap = a + toothHalf;
        const x0 = g.x + Math.cos(am) * R * 0.84, y0 = g.y + Math.sin(am) * R * 0.84;
        const x1 = g.x + Math.cos(am) * toothR, y1 = g.y + Math.sin(am) * toothR;
        const x2 = g.x + Math.cos(ap) * toothR, y2 = g.y + Math.sin(ap) * toothR;
        const x3 = g.x + Math.cos(ap) * R * 0.84, y3 = g.y + Math.sin(ap) * R * 0.84;
        // 外沿横档是齿顶，两个短边把齿从轮缘切出来。
        s.line(x1, y1, x2, y2, 0.038, metal, 0.88, false, 0, 0.28);
        s.line(x0, y0, x1, y1, 0.026, edge, 0.55 + beat * 0.14, true, 0, 0.3);
        s.line(x3, y3, x2, y2, 0.026, metal, 0.8, true, 0, 0.3);
        if (j === 0) s.glow((x1 + x2) * 0.5, (y1 + y2) * 0.5, 0.035, edge, 0.08 + click * 0.35, 2);
      }

      // 轮辐按齿数的一半分格，轮轴亮度与擒纵节拍同步。
      for (let j = 0; j < g.spokes; j++) {
        const a = rot + (j / g.spokes) * TAU + Math.PI / g.spokes;
        const x0 = g.x + Math.cos(a) * R * 0.16, y0 = g.y + Math.sin(a) * R * 0.16;
        const x1 = g.x + Math.cos(a) * R * 0.7, y1 = g.y + Math.sin(a) * R * 0.7;
        s.line(x0, y0, x1, y1, 0.045, metal, 0.74, false, 0, 0.3);
        s.line(x0, y0, x1, y1, 0.014, edge, 0.32 + beat * 0.18, true, 0, 0.25);
      }

      // 轴套与热度场：先累加标量热度，最后统一映射成火花色带。
      s.disc(g.x, g.y, R * 0.16, shadow, 0.92, 0.12, false);
      s.ring(g.x, g.y, R * 0.14, 0.024, edge, 0.78 + click * 0.2, 0.35, true);
      s.disc(g.x, g.y, R * (0.055 + click * 0.018), edge, 0.7 + click * 0.25, 0.22, true);
      s.heatGlow(g.x, g.y, R * 0.2, heat * (0.16 + 0.2 * beat), 2);

      // 擒纵轮的一颗跳齿：每次咬合时留下短促的亮芯。
      const aa = rot + Math.PI / nTeeth;
      const ax = g.x + Math.cos(aa) * toothR, ay = g.y + Math.sin(aa) * toothR;
      s.glint(ax, ay, 0.035 + click * 0.03, edge, 0.18 + click * 0.7, aa, 0.14);
    }

    // 偏心擒纵杆：枢轴跟随最后绘制的齿轮，端点按轮数选在空隙处，避免悬空或扫过邻轮。
    const swing = Math.sin(time * tempo * 2 + c.phase) * 0.24;
    const pivot = c.gears[c.gears.length - 1];
    const lever = [
      { dx: 0.4, dy: 0.48 },  // 两轮：从右上轮伸向右下方的空区
      { dx: 0.11, dy: 0.38 }, // 三轮：从下轮伸向画面底部
      { dx: -0.45, dy: 0.34 }, // 四轮：从右下小轮连向下方轮组外侧
    ][c.gears.length - 2];
    const leverLength = Math.hypot(lever.dx, lever.dy);
    const sway = swing * 0.3;
    const tipX = pivot.x + lever.dx - (lever.dy / leverLength) * sway;
    const tipY = pivot.y + lever.dy + (lever.dx / leverLength) * sway;
    const pivotX = pivot.x, pivotY = pivot.y;
    s.disc(pivotX, pivotY, 0.045, shadow, 0.9, 0.1, false);
    s.ring(pivotX, pivotY, 0.04, 0.018, edge, 0.8, 0.3, true);
    s.line(pivotX, pivotY, tipX, tipY, 0.045, metal, 0.84, false, 0, 0.25);
    s.line(pivotX, pivotY, tipX, tipY, 0.016, edge, 0.58, true, 0, 0.25);
    s.disc(tipX, tipY, 0.055, shadow, 0.92, 0.12, false);
    s.ring(tipX, tipY, 0.045, 0.02, spark, 0.62 + 0.25 * heat, 0.35, true);
    s.glow(tipX, tipY, 0.055, spark, heat * (0.24 + 0.18 * Math.max(0, Math.sin(time * tempo * 2 + c.phase))), 2);

    // 细小的同步火花只在擒纵杆经过极点时出现，使用连续正弦而非逐帧随机。
    const tick = Math.pow(Math.max(0, Math.sin(time * tempo * 2 + c.phase)), 18);
    if (tick > 0.01) {
      // 半速旋转在奇数节拍下会留下半圈相位差；用整数圈速度保持 t=0/1 闭合。
      const sparkTurns = Math.ceil(tempo / 2);
      for (let i = 0; i < 4; i++) {
        const a = c.phase + i * TAU / 4 + time * sparkTurns;
        const r0 = 0.1 + i * 0.012, r1 = r0 + 0.07 * tick;
        s.line(tipX + Math.cos(a) * r0, tipY + Math.sin(a) * r0, tipX + Math.cos(a) * r1, tipY + Math.sin(a) * r1,
          0.012, spark, tick * (0.42 - i * 0.05), true, 0.55, 0.3);
      }
    }

    s.emit(ramp, true, 0.72 * heat);
  },
});
