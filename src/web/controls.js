// 根据 schema 生成参数控件（颜色 / 滑杆 / 下拉 / 开关）
import { h, clamp } from './dom.js';

/**
 * @param root     容器
 * @param schema   [{ key, label, type, min, max, step, options, hint }]
 * @param values   当前值
 * @param onChange (key, value) => void
 * @returns { set(key, value) } 供"重置 / 随机"时回写控件
 */
export function buildControls(root, schema, values, onChange) {
  const refs = new Map();
  root.replaceChildren();

  for (const f of schema) {
    const v = values[f.key];
    const emit = (val) => onChange(f.key, val);
    const row = h('div', { class: `ctl ctl-${f.type}` });
    row.append(h('span', { class: 'ctl-label', title: f.hint || f.label }, f.label));
    let a, b;

    if (f.type === 'color') {
      a = h('input', { type: 'color', value: v });
      b = h('input', { type: 'text', class: 'mono', value: v, spellcheck: false, maxLength: 7 });
      a.addEventListener('input', () => { b.value = a.value; emit(a.value); });
      b.addEventListener('change', () => {
        let s = b.value.trim();
        if (!s.startsWith('#')) s = '#' + s;
        if (/^#[0-9a-f]{6}$/i.test(s)) { a.value = s.toLowerCase(); b.value = a.value; emit(a.value); }
        else b.value = a.value;
      });
      row.append(a, b);
    } else if (f.type === 'range' || f.type === 'int') {
      const step = f.step ?? (f.type === 'int' ? 1 : 0.01);
      if (f.key === 'seed') {
        // 种子：数字框 + 掷骰子
        a = h('input', { type: 'number', min: f.min, max: f.max, step: 1, value: v });
        b = h('button', { class: 'btn small dice', title: '随机种子', text: '随机' });
        a.addEventListener('change', () => {
          const x = clamp(Math.round(Number(a.value) || 0), f.min, f.max);
          a.value = x;
          emit(x);
        });
        b.addEventListener('click', () => {
          const x = Math.floor(Math.random() * (f.max - f.min + 1)) + f.min;
          a.value = x;
          emit(x);
        });
      } else {
        a = h('input', { type: 'range', min: f.min, max: f.max, step, value: v });
        b = h('input', { type: 'number', class: 'mono', min: f.min, max: f.max, step, value: v });
        a.addEventListener('input', () => { b.value = a.value; emit(Number(a.value)); });
        b.addEventListener('change', () => {
          let x = Number(b.value);
          if (!Number.isFinite(x)) x = values[f.key];
          x = clamp(x, f.min, f.max);
          b.value = x;
          a.value = x;
          emit(x);
        });
      }
      row.append(a, b);
    } else if (f.type === 'select') {
      a = h('select', {}, ...f.options.map(([val, label]) => h('option', { value: val, selected: val === v }, label)));
      a.addEventListener('change', () => emit(a.value));
      row.append(a);
    } else if (f.type === 'bool') {
      a = h('input', { type: 'checkbox', checked: !!v });
      a.addEventListener('change', () => emit(a.checked));
      row.append(a);
    }
    refs.set(f.key, { f, a, b });
    root.append(row);
  }

  return {
    set(key, val) {
      const r = refs.get(key);
      if (!r) return;
      if (r.f.type === 'bool') r.a.checked = !!val;
      else {
        r.a.value = val;
        if (r.b && r.f.type !== 'range' && r.f.type !== 'int') r.b.value = val;
        if (r.b && (r.f.type === 'range' || r.f.type === 'int')) r.b.value = val;
      }
    },
  };
}
