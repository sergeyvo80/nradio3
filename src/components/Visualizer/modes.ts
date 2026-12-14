// Полноэкранные режимы визуализатора (кроме bars/wave — они исторически
// в Visualizer.tsx). Каждый режим — фабрика рендерера со своим состоянием
// (сглаживание энергий, история спектра), данные берёт из Spectrum.
// Правила скила (docs/skill-visualizer.md): один getAnalyser(), цвета из
// CSS-переменных каждый кадр, псевдо-VU деградирует, звук не трогаем.

export interface Spectrum {
  /** значение полосы 0..1: логарифмический обход спектра или псевдо-VU */
  read(i: number, bands: number): number;
  /** усреднённая энергия трети спектра: 0 — басы, 1 — середина, 2 — верха */
  energy(third: 0 | 1 | 2): number;
  /** цвета темы, читаются каждый кадр (смена темы без подписок) */
  accent: string;
  cap: string;
  bg: string;
  /** цветная версия режима (монохромная — по умолчанию) */
  colorful: boolean;
  /** цвет полосы по индексу: радуга для цветных версий */
  bandColor(i: number, bands: number): string;
}

export type ModeRenderer = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  t: number,
  spectrum: Spectrum,
) => void;

// порядок режимов визуализатора: клики циклически идут по списку.
// Все режимы цветные; для wave дополнительно вернули монохромную волну
// (фирменная синусоида компактной панели — она дефолт и сброс после
// выхода из фуллскрина)
export const MODES = ['bars', 'wave', 'aurora', 'ridges', 'pulse', 'orbs', 'vu', 'tree', 'treewave'] as const;
export type Mode = (typeof MODES)[number];

export interface Step {
  mode: Mode;
  colorful: boolean;
}

export const STEPS: Step[] = [
  { mode: 'treewave', colorful: true },
  { mode: 'tree', colorful: true },
  { mode: 'bars', colorful: true },
  { mode: 'wave', colorful: false },
  { mode: 'wave', colorful: true },
  ...MODES.filter((m) => m !== 'bars' && m !== 'wave' && m !== 'tree' && m !== 'treewave').map((m) => ({ mode: m, colorful: true })),
];

// монохромная волна — дефолт компактной панели
export const WAVE_MONO_STEP = STEPS.findIndex((s) => s.mode === 'wave' && !s.colorful);

// «Aurora»: три слоя волн — бас качает нижний широкий слой, середина —
// средний, верха — тонкую яркую кромку. Монохром (акцент темы) по умолчанию;
// цветная версия — «настоящее сияние»: фиолетовый низ, циан, зелёная кромка.
export const createAurora = (): ModeRenderer => {
  const eased = [0.3, 0.3, 0.3];
  const layers = [
    { horizon: 0.80, ampK: 1.15, alpha: 0.16, lw: 0, f1: 1.15, f2: 2.31, sp: 0.42 },
    { horizon: 0.68, ampK: 0.85, alpha: 0.30, lw: 0, f1: 1.85, f2: 3.17, sp: 0.75 },
    { horizon: 0.58, ampK: 0.60, alpha: 1.00, lw: 2, f1: 2.60, f2: 4.41, sp: 1.25 },
  ];
  // цветные оттенки слоёв: фиолетовый / циан / зелёный (как полярное сияние)
  const HUES = [275, 190, 130];

  return (ctx, w, h, dpr, t, spectrum) => {
    const step = Math.max(4, Math.round(6 * dpr));

    layers.forEach((L, li) => {
      eased[li] += (spectrum.energy(li as 0 | 1 | 2) - eased[li]) * 0.06;
      const hue = spectrum.colorful ? HUES[li] : null;
      const fill = hue != null ? `hsl(${hue} 80% 55%)` : spectrum.accent;
      const edge = hue != null ? `hsl(${hue} 90% 65%)` : spectrum.accent;

      const waveY = (x: number) => {
        const p = x / w;
        const amp = eased[li] * L.ampK * h * 0.34;
        const s = Math.sin(p * L.f1 * Math.PI * 2 + t * 0.045 * L.sp) * 0.62
                + Math.sin(p * L.f2 * Math.PI * 2 - t * 0.045 * L.sp * 1.63) * 0.38;
        return h * L.horizon - amp * s;
      };

      // заливка слоя полупрозрачным цветом вниз до низа экрана
      ctx.globalAlpha = L.alpha;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, waveY(0));
      for (let x = step; x <= w; x += step) ctx.lineTo(x, waveY(x));
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // кромка волны: у полупрозрачных слоёв чуть ярче заливки,
      // у верхнего — полная линия 2px
      ctx.globalAlpha = L.alpha < 1 ? Math.min(1, L.alpha + 0.35) : 1;
      ctx.beginPath();
      ctx.moveTo(0, waveY(0));
      for (let x = step; x <= w; x += step) ctx.lineTo(x, waveY(x));
      ctx.lineWidth = (L.lw || 1) * dpr;
      ctx.strokeStyle = edge;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  };
};

// «Хребты»: спектр-история стеком вверх (Joy Division / Unknown Pleasures).
// Раз в 3 кадра снимаем сечение спектра; каждое рисуется гребнём, заливка
// фоном перекрывает предыдущие линии, новейший — ярче. В цветной версии
// гребни идут по оттенкам от мадженты (старые) к весенней зелени (новые).
export const createRidges = (): ModeRenderer => {
  const ROWS = 16;
  const BANDS = 28;
  const history: number[][] = [];
  let skip = 0;

  return (ctx, w, h, dpr, t, spectrum) => {
    if (skip === 0) {
      const row: number[] = [];
      for (let i = 0; i < BANDS; i += 1) row.push(spectrum.read(i, BANDS));
      history.push(row);
      if (history.length > ROWS) history.shift();
    }
    skip = (skip + 1) % 3;

    // сечение — плавная кривая через полосы (косинусная интерполяция)
    const sample = (row: number[], p: number) => {
      const x = p * (BANDS - 1);
      const i = Math.floor(x);
      const f = x - i;
      const a = row[i];
      const b = row[Math.min(BANDS - 1, i + 1)];
      return a + (b - a) * ((1 - Math.cos(f * Math.PI)) / 2);
    };

    const step = Math.max(3 * dpr, Math.round(w / 140));
    const top = h * 0.26;
    const rowGap = (h * 0.60) / ROWS;
    const amp = h * 0.22;

    history.forEach((row, r) => {
      const base = top + r * rowGap;
      const alpha = 0.25 + 0.75 * ((r + 1) / history.length);
      const hue = 300 - (r / Math.max(1, history.length - 1)) * 160;

      // силуэт гребня
      const ridge = (build: () => void) => {
        ctx.beginPath();
        ctx.moveTo(0, base);
        for (let x = 0; x <= w; x += step) ctx.lineTo(x, base - sample(row, x / w) * amp);
        ctx.lineTo(w, base);
        build();
      };

      // заливка цветом фона — гребни перекрывают друг друга
      ridge(() => {
        ctx.globalAlpha = 1;
        ctx.fillStyle = spectrum.bg;
        ctx.fill();
      });

      // линия гребня: старые бледнее; в цветной версии — свой оттенок у ряда
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeStyle = spectrum.colorful
        ? `hsl(${Math.round(hue)} 85% 60%)`
        : spectrum.accent;
      ridge(() => ctx.stroke());
      ctx.globalAlpha = 1;
    });
  };
};

// «Пульс»: радиальный спектр вокруг центра — ядро дышит басом,
// лучи растут из кольца, вся конструкция медленно вращается. В цветной
// версии лучи радужные по полосе, ядро — синее, кольцо — маджента.
export const createPulse = (): ModeRenderer => {
  const BANDS = 32;
  const vals = new Array(BANDS).fill(0);
  let rot = 0;

  return (ctx, w, h, dpr, t, spectrum) => {
    rot += 0.0025;

    // сглаживание лучей: спад как в bars
    for (let i = 0; i < BANDS; i += 1) {
      const v = spectrum.read(i, BANDS);
      vals[i] = Math.max(v, vals[i] * 0.90);
    }

    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.20;
    const maxLen = Math.min(w, h) * 0.30;
    const core = R * (0.85 + spectrum.energy(0) * 0.35);

    // пульсирующее ядро
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = spectrum.colorful ? 'hsl(205 80% 55%)' : spectrum.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, core, 0, Math.PI * 2);
    ctx.fill();

    // кольцо ядра
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = spectrum.colorful ? 'hsl(330 80% 62%)' : spectrum.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, core, 0, Math.PI * 2);
    ctx.stroke();

    // лучи спектра
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5 * dpr, ((Math.PI * core) / BANDS) * 0.45);
    for (let i = 0; i < BANDS; i += 1) {
      const v = vals[i];
      if (v < 0.02) continue;
      const angle = rot + (i / BANDS) * Math.PI * 2;
      const len = Math.max(2 * dpr, v * maxLen);
      ctx.globalAlpha = 0.35 + 0.65 * v;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * core, cy + Math.sin(angle) * core);
      ctx.lineTo(cx + Math.cos(angle) * (core + len), cy + Math.sin(angle) * (core + len));
      ctx.strokeStyle = spectrum.colorful
        ? spectrum.bandColor(i, BANDS)
        : spectrum.accent;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
  };
};

// «Orbs»: три шара — цветовые каналы (бас, середина, верха). Радиус
// каждого дышит энергией своего канала, лёгкое покачивание по времени;
// оттенки как в aurora: фиолетовый / циан / зелёный
export const createOrbs = (): ModeRenderer => {
  const eased = [0.3, 0.3, 0.3];
  const HUES = [275, 190, 130];

  return (ctx, w, h, dpr, t, spectrum) => {
    // бас слева, середина в центре, верха справа
    const xs = [w * 0.25, w * 0.5, w * 0.75];
    const baseR = Math.min(w, h) * 0.16;

    for (let i = 0; i < 3; i += 1) {
      eased[i] += (spectrum.energy(i as 0 | 1 | 2) - eased[i]) * 0.08;
      const bob = Math.sin(t * 0.001 * (0.9 + i * 0.3)) * h * 0.02;
      const cy = h * 0.5 + bob;
      const r = baseR * (0.55 + eased[i] * 1.9);
      const hue = HUES[i];

      // мягкий ореол: пара прозрачных кругов побольше
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = `hsl(${hue} 80% 55%)`;
      ctx.beginPath();
      ctx.arc(xs[i], cy, r * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.1;
      ctx.beginPath();
      ctx.arc(xs[i], cy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // тело шара и кромка
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(xs[i], cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeStyle = `hsl(${hue} 90% 65%)`;
      ctx.beginPath();
      ctx.arc(xs[i], cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };
};

// «VU»: два аналоговых индикатора уровня, как на старых магнитофонах —
// левый (низ+середина) и правый (середина+верха) каналы. Баллистика VU:
// стрелка резко поднимается и плавно падает; шкала в дБ с красным
// сектором перегруза; лёгкий дрожит — как у настоящей стрелки
export const createVU = (): ModeRenderer => {
  const levels = [0.12, 0.12];
  // деления шкалы в дБ: стрелка ходит от -20 до +3
  const DB_MARKS = [-20, -10, -7, -5, -3, -1, 0, 1, 2, 3];
  const A0 = -Math.PI * 0.75; // левый край шкалы (135°)
  const dbToAngle = (db: number) => A0 + ((db + 20) / 23) * (Math.PI / 2);

  return (ctx, w, h, dpr, t, spectrum) => {
    const targets = [
      Math.min(1, spectrum.energy(0) * 0.85 + spectrum.energy(1) * 0.6),
      Math.min(1, spectrum.energy(1) * 0.6 + spectrum.energy(2) * 1.05),
    ];
    for (let c = 0; c < 2; c += 1) {
      // баллистика VU: быстрый подъём, медленный спад
      levels[c] = targets[c] > levels[c]
        ? levels[c] + (targets[c] - levels[c]) * 0.3
        : levels[c] * 0.93;
    }

    // два циферблата: левый и правый
    const gauges: Array<{ cx: number; label: string; level: number; hue: number }> = [
      { cx: w * 0.27, label: 'L', level: levels[0], hue: 205 },
      { cx: w * 0.73, label: 'R', level: levels[1], hue: 330 },
    ];

    gauges.forEach((g) => {
      const pivotY = h * 0.82;
      const r = Math.min(w * 0.21, h * 0.52);

      // сектор шкалы: лёгкая подсветка лица
      ctx.globalAlpha = 0.05;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(g.cx, pivotY);
      ctx.arc(g.cx, pivotY, r, A0, A0 + Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // обод шкалы
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.2 * dpr;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(g.cx, pivotY, r, A0, A0 + Math.PI / 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // красный сектор перегруза (0..+3 дБ)
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = 'hsl(0 85% 55%)';
      ctx.beginPath();
      ctx.arc(g.cx, pivotY, r * 0.97, dbToAngle(0), dbToAngle(3));
      ctx.stroke();

      // деления и подписи дБ
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#ffffff';
      DB_MARKS.forEach((db) => {
        const a = dbToAngle(db);
        const inner = r * ([-20, -10, 0, 3].includes(db) ? 0.88 : 0.93);
        ctx.lineWidth = ([-20, -10, 0, 3].includes(db) ? 1.6 : 1) * dpr;
        ctx.beginPath();
        ctx.moveTo(g.cx + Math.cos(a) * inner, pivotY + Math.sin(a) * inner);
        ctx.lineTo(g.cx + Math.cos(a) * r, pivotY + Math.sin(a) * r);
        ctx.stroke();
        // цифры у крупных делений
        if ([-20, -10, 0, 3].includes(db)) {
          ctx.font = `${Math.round(r * 0.09)}px system-ui`;
          ctx.textAlign = 'center';
          ctx.fillText(
            String(db),
            g.cx + Math.cos(a) * r * 1.12,
            pivotY + Math.sin(a) * r * 1.12,
          );
        }
      });
      ctx.globalAlpha = 1;

      // метка канала (L / R) в центре лица
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = `hsl(${g.hue} 80% 65%)`;
      ctx.font = `700 ${Math.round(r * 0.16)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText(g.label, g.cx, pivotY - r * 0.25);
      ctx.globalAlpha = 1;

      // стрелка: баллистика + лёгкое дрожание; янтарная, как на магнитофоне
      const needleDb = -20 + g.level * 23 + Math.sin(t * 0.02) * 0.15;
      const a = dbToAngle(needleDb);
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = 'hsl(45 95% 60%)';
      ctx.beginPath();
      ctx.moveTo(g.cx + Math.cos(a) * r * 0.1, pivotY + Math.sin(a) * r * 0.1);
      ctx.lineTo(g.cx + Math.cos(a) * r * 0.99, pivotY + Math.sin(a) * r * 0.99);
      ctx.stroke();
      // ось стрелки
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'hsl(45 95% 60%)';
      ctx.beginPath();
      ctx.arc(g.cx, pivotY, 2.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  };
};

// «Tree»: новогодняя ёлка с гирляндами. Контур елки из трёх ярусов
// веток, ствол; гирлянды — огни на ветках, мигающие в такт частотным
// полосам (бас качает нижние ярусы, верха — верхушку и звезду);
// падающий снег на фоне. Звезда на верхушке пульсирует энергии верхов
// «Ёлка на цветной волне»: радужная огибающая во всю ширину экрана
// позади, ёлка сверху. Огибающая дышит спектром симметрично (басы в
// центре, верха по краям), кромки светятся; ёлка — обычный рендер tree.
export const createTreeWave = (): ModeRenderer => {
  const tree = createTree();

  return (ctx, w, h, dpr, t, spectrum) => {
    const bands = 40;
    const midY = h * 0.52;
    const unit = Math.min(w, h);
    const half = (bands - 1) / 2;

    // радужный градиент поперёк экрана (как у цветного осциллоскопа)
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    for (let k = 0; k <= 6; k += 1) grad.addColorStop(k / 6, `hsl(${180 + k * 30} 85% 60%)`);

    // амплитуда симметрично от центра: басы качают середину, верха — края
    const amp = (i: number) => {
      const dist = Math.abs(i - half) / half;
      return spectrum.read(Math.floor(dist * half), bands) * h * 0.4;
    };

    // полупрозрачная заливка огибающей
    ctx.beginPath();
    for (let i = 0; i < bands; i += 1) {
      const x = (i / (bands - 1)) * w;
      const v = amp(i);
      if (i === 0) ctx.moveTo(x, midY - v);
      else ctx.lineTo(x, midY - v);
    }
    for (let i = bands - 1; i >= 0; i -= 1) {
      const x = (i / (bands - 1)) * w;
      ctx.lineTo(x, midY + amp(i));
    }
    ctx.closePath();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = grad;
    ctx.fill();

    // светящиеся кромки сверху и снизу
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2 * dpr, unit * 0.01);
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.9;
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      for (let i = 0; i < bands; i += 1) {
        const x = (i / (bands - 1)) * w;
        const v = amp(i) * side;
        if (i === 0) ctx.moveTo(x, midY - v);
        else ctx.lineTo(x, midY - v);
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    tree(ctx, w, h, dpr, t, spectrum);
  };
};

const BANDS_ = 24;

export const createTree = (): ModeRenderer => {
  // снег: x (0..1), скорость, фаза
  const flakes = Array.from({ length: 50 }, (_, i) => ({
    x: (i * 137) % 100 / 100,
    speed: 0.02 + ((i * 53) % 40) / 1000,
    phase: (i * 97) % 628 / 100,
  }));
  // шары: фиксированные позиции на ярусах
  // fx — доля половины ширины кроны на своей высоте, fy — доля высоты ёлки
  const BALLS = [
    { fx: -0.55, fy: 0.22, hue: 0 },
    { fx: 0.55, fy: 0.30, hue: 45 },
    { fx: -0.45, fy: 0.44, hue: 190 },
    { fx: 0.50, fy: 0.50, hue: 0 },
    { fx: -0.60, fy: 0.62, hue: 45 },
    { fx: 0.12, fy: 0.64, hue: 300 },
    { fx: 0.62, fy: 0.76, hue: 190 },
    { fx: -0.25, fy: 0.80, hue: 0 },
    { fx: 0.28, fy: 0.90, hue: 45 },
    { fx: -0.65, fy: 0.92, hue: 300 },
  ];

  return (ctx, w, h, dpr, t, spectrum) => {
    const cx = w / 2;
    // масштаб ёлки — от МЕНЬШЕЙ стороны экрана: в фуллскрине остаётся
    // компактной по центру (как в мини-панели), не растягивается в ширину
    const treeH = Math.min(w, h) * 0.74;
    const groundY = h * 0.88;
    const topY = groundY - treeH;
    // ширина кроны пропорциональна ВЫСОТЕ (классика: ёлка заметно выше,
    // чем шире) — в узкой панели шапки не разъезжается на всю ширину
    const halfW = treeH * 0.36;
    const unit = Math.min(w, h);

    // --- снег ---
    ctx.fillStyle = '#ffffff';
    flakes.forEach((f) => {
      const fy = ((t * 0.00006 * f.speed * 1000 + f.phase) % 1) * groundY;
      const fx = (f.x + Math.sin(t * 0.0004 + f.phase) * 0.02) * w;
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.2 * dpr, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // --- ствол ---
    const trunkW = unit * 0.035;
    ctx.fillStyle = 'hsl(25 45% 32%)';
    ctx.fillRect(cx - trunkW / 2, groundY - treeH * 0.03, trunkW, treeH * 0.07);

    // --- силуэт: три наложенных яруса-треугольника (плоский вектор) ---
    const tier = (apexY: number, baseY: number, half: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, apexY);
      ctx.lineTo(cx + half, baseY);
      ctx.lineTo(cx - half, baseY);
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = 'hsl(145 45% 31%)';
    tier(topY, topY + treeH * 0.50, halfW * 0.55);            // верхний
    tier(topY + treeH * 0.24, topY + treeH * 0.76, halfW * 0.78); // средний
    tier(topY + treeH * 0.50, groundY - treeH * 0.02, halfW);  // нижний
    // тёмная кромка под каждым ярусом — «слоистость» веток
    ctx.fillStyle = 'hsl(145 50% 22%)';
    const skirts = [
      { y: topY + treeH * 0.50, half: halfW * 0.55 },
      { y: topY + treeH * 0.76, half: halfW * 0.78 },
      { y: groundY - treeH * 0.02, half: halfW },
    ];
    skirts.forEach((s) => {
      ctx.fillRect(cx - s.half, s.y - unit * 0.008, s.half * 2, unit * 0.016);
    });

    // --- гирлянда: золотые сваги, каждая мигает СВОЕЙ полосой ---
    // сырой спектр без сглаживания + быстрый строб — огни дёргаются в такт
    const swags = [
      { y: topY + treeH * 0.30, half: halfW * 0.36 },
      { y: topY + treeH * 0.42, half: halfW * 0.50 },
      { y: topY + treeH * 0.58, half: halfW * 0.62 },
      { y: topY + treeH * 0.70, half: halfW * 0.74 },
      { y: topY + treeH * 0.84, half: halfW * 0.88 },
    ];
    const midE = spectrum.energy(1);
    ctx.strokeStyle = 'hsl(45 90% 62%)';
    ctx.lineWidth = Math.max(1 * dpr, unit * 0.008);
    ctx.lineCap = 'round';
    swags.forEach((s, j) => {
      const beat = spectrum.read(4 + j * 4, BANDS_);
      const strobe = 0.55 + 0.45 * Math.abs(Math.sin(t * 0.02 + j * 1.9));
      ctx.globalAlpha = Math.min(1, 0.25 + (beat * 0.75 + midE * 0.25) * strobe);
      ctx.beginPath();
      ctx.moveTo(cx - s.half, s.y);
      ctx.quadraticCurveTo(cx, s.y + treeH * 0.06, cx + s.half, s.y);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // --- шары: мигают каждый своей полосой, без сглаживания ---
    const lightR = unit * 0.016;
    BALLS.forEach((b, k) => {
      const fy = b.fy;
      const tierHalf = fy < 0.5
        ? halfW * (0.55 + (0.78 - 0.55) * Math.max(0, (fy - 0.24) / 0.52))
        : halfW * (0.78 + (1 - 0.78) * Math.max(0, (fy - 0.50) / 0.48));
      const bx = cx + b.fx * tierHalf;
      const by = topY + fy * treeH;
      const beat = spectrum.read((k * 3) % BANDS_, BANDS_);
      const strobe = 0.5 + 0.5 * Math.abs(Math.sin(t * 0.024 + k * 2.3));
      const glow = beat * strobe;
      // ореол
      ctx.globalAlpha = 0.2 + glow * 0.7;
      ctx.fillStyle = `hsl(${b.hue} 90% 60%)`;
      ctx.beginPath();
      ctx.arc(bx, by, lightR * (1.6 + glow), 0, Math.PI * 2);
      ctx.fill();
      // сам шар
      ctx.globalAlpha = 0.75 + glow * 0.25;
      ctx.fillStyle = `hsl(${b.hue} 85% ${52 + glow * 22}%)`;
      ctx.beginPath();
      ctx.arc(bx, by, lightR * (0.8 + glow * 0.35), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // --- звезда на верхушке: быстрый пульс энергией верхов ---
    const starR = unit * (0.035 + spectrum.energy(2) * 0.022);
    ctx.save();
    ctx.translate(cx, topY);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = 'hsl(45 95% 62%)';
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const rr = (i % 2 === 0 ? starR : starR * 0.45) * (1 + Math.sin(t * 0.02) * 0.2);
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;

    // --- бас подсвечивает крону изнутри ---
    const bassGlow = spectrum.energy(0);
    ctx.globalAlpha = bassGlow * 0.3;
    ctx.fillStyle = 'hsl(145 60% 45%)';
    ctx.beginPath();
    ctx.moveTo(cx, topY + treeH * 0.18);
    ctx.lineTo(cx + halfW * 0.8, groundY - treeH * 0.04);
    ctx.lineTo(cx - halfW * 0.8, groundY - treeH * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  };
};
