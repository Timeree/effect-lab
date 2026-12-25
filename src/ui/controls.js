// 根据 schema 生成参数控件（颜色 / 滑杆 / 下拉 / 开关）
// 版式：标签 + 控件 + 静默数值；数值聚焦时才显示输入框外观。
import { h, clamp } from './dom.js';

const pct = (v, min, max) => {
  if (!(max > min)) return 0;
  return Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
};

function styleRange(input, v, min, max) {
  input.style.setProperty('--p', pct(v, min, max).toFixed(2) + '%');
}

function decimalPlaces(value) {
  const [coefficient, exponent = '0'] = Number(value).toString().toLowerCase().split('e');
  return Math.max(0, (coefficient.split('.')[1]?.length || 0) - Number(exponent));
}

function normalizeNumeric(value, f, step) {
  let x = value;
  if (f.type === 'int') x = Math.round(x);
  else if (step > 0) {
    const steps = Math.round((x - f.min) / step + 1e-9);
    const places = Math.min(12, Math.max(decimalPlaces(f.min), decimalPlaces(step)) + 2);
    x = Number((f.min + steps * step).toFixed(places));
  }
  return clamp(x, f.min, f.max);
}

/**
 * @param root     容器
 * @param schema   [{ key, label, type, min, max, step, options, hint }]
 * @param values   当前值
 * @param onChange (key, value, live) => void，live 为连续拖动的颜色或滑杆
 * @returns { set(key, value) } 供"重置 / 随机"时回写控件
 */
export function buildControls(root, schema, values, onChange) {
  const refs = new Map();
  root.replaceChildren();

  for (const f of schema) {
    const v = values[f.key];
    const ref = { f, a: null, b: null, current: v };
    const emit = (val, live = false) => { ref.current = val; onChange(f.key, val, live); };
    const row = h('div', { class: `ctl ctl-${f.type}` });
    row.append(h('span', { class: 'ctl-label', title: f.hint || f.label }, f.label));
    let a, b;

    if (f.type === 'color') {
      a = h('input', { type: 'color', value: v, 'aria-label': f.label });
      b = h('input', { type: 'text', class: 'ctl-num', value: v, spellcheck: false, maxLength: 7, 'aria-label': f.label + ' 十六进制' });
      a.addEventListener('input', () => { b.value = a.value; emit(a.value, true); });
      b.addEventListener('change', () => {
        let s = b.value.trim();
        if (!s.startsWith('#')) s = '#' + s;
        if (/^#[0-9a-f]{6}$/i.test(s)) { a.value = s.toLowerCase(); b.value = a.value; emit(a.value); }
        else b.value = a.value;
      });
      b.addEventListener('focus', () => b.select());
      row.append(a, b);
    } else if (f.type === 'range' || f.type === 'int') {
      const step = f.step ?? (f.type === 'int' ? 1 : 0.01);
      if (f.key === 'seed') {
        // 种子：数字框 + 掷骰子
        a = h('input', { type: 'number', class: 'ctl-num', min: f.min, max: f.max, step: 1, value: v, 'aria-label': f.label });
        b = h('button', { class: 'dice', type: 'button', title: '随机种子', text: '随机' });
        a.addEventListener('change', () => {
          const raw = a.value.trim();
          const input = raw ? Number(raw) : NaN;
          const x = clamp(Math.round(Number.isFinite(input) ? input : ref.current), f.min, f.max);
          a.value = x;
          emit(x);
        });
        b.addEventListener('click', () => {
          const x = Math.floor(Math.random() * (f.max - f.min + 1)) + f.min;
          a.value = x;
          emit(x);
        });
        row.append(a, b);
      } else {
        a = h('input', { type: 'range', min: f.min, max: f.max, step, value: v, 'aria-label': f.label });
        b = h('input', { type: 'number', class: 'ctl-num', min: f.min, max: f.max, step, value: v, 'aria-label': f.label + ' 数值' });
        styleRange(a, v, f.min, f.max);
        a.addEventListener('input', () => {
          const x = normalizeNumeric(Number(a.value), f, step);
          a.value = x;
          b.value = x;
          styleRange(a, x, f.min, f.max);
          emit(x, true);
        });
        b.addEventListener('change', () => {
          const raw = b.value.trim();
          let x = raw ? Number(raw) : NaN;
          if (!Number.isFinite(x)) x = ref.current;
          x = normalizeNumeric(x, f, step);
          b.value = x;
          a.value = x;
          styleRange(a, x, f.min, f.max);
          emit(x);
        });
        b.addEventListener('focus', () => b.select());
        row.append(a, b);
      }
    } else if (f.type === 'select') {
      a = h('select', { 'aria-label': f.label }, ...f.options.map(([val, label]) => h('option', { value: val, selected: val === v }, label)));
      a.addEventListener('change', () => emit(a.value));
      row.append(a);
    } else if (f.type === 'bool') {
      const box = h('input', { type: 'checkbox', checked: !!v, 'aria-label': f.label });
      box.addEventListener('change', () => emit(box.checked));
      a = h('label', { class: 'switch' }, box, h('span', { class: 'switch-track', 'aria-hidden': 'true' }));
      row.append(a);
    }
    ref.a = a; ref.b = b;
    refs.set(f.key, ref);
    root.append(row);
  }

  return {
    set(key, val) {
      const r = refs.get(key);
      if (!r) return;
      r.current = val;
      const f = r.f;
      if (f.type === 'bool') { r.a.querySelector('input').checked = !!val; return; }
      if (f.type === 'range' || f.type === 'int') {
        r.a.value = val;
        if (r.b) r.b.value = val;
        if (f.key !== 'seed') styleRange(r.a, val, f.min, f.max);
        return;
      }
      if (f.type === 'color') {
        r.a.value = val;
        r.b.value = val;
        return;
      }
      r.a.value = val;
    },
  };
}
