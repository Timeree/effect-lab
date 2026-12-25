// 与全画布逐像素参考实现对照，防止行裁剪丢失圆弧、圆头和半像素边界。
import assert from 'node:assert/strict';
import test from 'node:test';
import { Surface, RNG, TAU, sdSegment, smoothstep } from '../src/core/index.js';

test('三角形支持任意绕序、平边及画布裁剪，拼接时共边不漏光也不叠亮', () => {
  const s = new Surface(16, 12), col = [1, 0.25, 0.5];
  for (const dx of [0, 0.0625, -0.0625]) {
    const a = [-1.5 + dx, -0.5], b = [0.5 + dx, -0.5];
    const c = [0.5 + dx, 0.5], d = [-1.5 + dx, 0.5];
    for (const [p, q] of [[[a,b,c], [a,d,c]], [[c,b,a], [d,c,a]], [[b,d,a], [c,d,b]]]) {
      s.clear();
      s.triangle(...p, col, 0.5, true);
      s.triangle(...q, col, 0.5, true);
      s.each((x, y, px, py) => {
        const expected = x < c[0] && y >= -0.5 && y < 0.5 ? 0.5 : 0;
        assert.equal(s.data[(py * s.w + px) * 4], expected, `dx=${dx} pixel ${px},${py}`);
      });
    }
  }
  s.clear();
  s.triangle([-1,-1], [0,0], [0.75,0.75], '#ffffff');
  s.triangle([-1,1], [-1,1], [0,1], '#ffffff');
  assert.ok(s.data.every(v => v === 0));
});

test('斜线、圆环和圆弧裁剪与逐像素浮点参考值完全一致', () => {
  const rng = new RNG(153), coord = () => rng.range(-1.6, 1.6);
  const col = [0.23, 0.44, 0.8], seg = [0, 0];
  for (const [w, h] of [[19, 34], [70, 49], [96, 96]]) {
    const s = new Surface(w, h), ref = new Surface(w, h);
    for (let i = 0; i < 80; i++) {
      s.clear(); ref.clear(); s.setZoom(rng.range(0.25, 2));
      const x = coord(), y = coord(), tx = i % 8 ? coord() : x, ty = i % 7 ? coord() : y;
      const radius = rng.range(0, 1.5), width = rng.range(0.001, 0.78), alpha = rng.next();
      const a0 = rng.angle() - TAU, a1 = a0 + rng.angle(), soft = i % 5 ? rng.next() : 0;
      const ax = s.X(x), ay = s.Y(y), bx = s.X(tx), by = s.Y(ty);
      const r = radius * s.unit, ihw = 2 / (width * s.unit);
      const weight = k => soft > 0 ? smoothstep(0, soft, k) : 1;
      s.line(x, y, tx, ty, width, col, alpha, false, 0.78, soft);
      s.ring(x, y, radius, width, col, alpha, soft, true);
      s.arc(x, y, radius, width, a0, a1, col, alpha, soft, false);
      for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
        sdSegment(px + 0.5, py + 0.5, ax, ay, bx, by, seg);
        const strength = 1 - seg[0] * ihw;
        if (strength > 0) ref.putPx(px, py, col, weight(strength) * alpha * (1 - 0.78 * seg[1]), false);
        const dx = px + 0.5 - ax, dy = py + 0.5 - ay;
        const k = 1 - Math.abs(Math.sqrt(dx * dx + dy * dy) - r) * ihw;
        if (k <= 0) continue;
        ref.putPx(px, py, col, weight(k) * alpha, true);
        let angle = (Math.atan2(dy, dx) - a0) % TAU;
        if (angle < 0) angle += TAU;
        if (angle <= a1 - a0) ref.putPx(px, py, col, weight(k) * alpha, false);
      }
      assert.deepEqual(s.data, ref.data, `${w}×${h} 样本 ${i}`);
    }
  }
});
