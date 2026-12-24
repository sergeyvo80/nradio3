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
export const MODES = ['bars', 'wave', 'aurora', 'ridges', 'pulse', 'orbs', 'vu', 'tree', 'treewave', 'dna', 'ocean', 'space', 'insects'] as const;
export type Mode = (typeof MODES)[number];

export interface Step {
  mode: Mode;
  colorful: boolean;
}

export const STEPS: Step[] = [
  { mode: 'treewave', colorful: true },
  { mode: 'dna', colorful: true },
  { mode: 'tree', colorful: true },
  { mode: 'bars', colorful: true },
  { mode: 'wave', colorful: false },
  { mode: 'wave', colorful: true },
  ...MODES.filter((m) => m !== 'bars' && m !== 'wave' && m !== 'tree' && m !== 'treewave' && m !== 'dna').map((m) => ({ mode: m, colorful: true })),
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

// «ДНК» — двойная спираль, видимая СБОКУ (как в классических
// анимациях): ось вертикальна по центру, основания лежат горизонтально
// между двумя остовами, глубина (вращение вокруг оси) управляет
// размером/яркостью шаров — передний крупный и яркий, задний мелкий.
// Пары A/T/G/C в различимых цветах, ~10 пар на виток (B-DNA). Остовы —
// непрерывные линии. Спираль плывёт вверх и медленно вращается; бас
// ускоряет вращение и «дышит» радиусом, средние — свечение остовов,
// верха — электроны; волна «транскрипции» расцепляет пары (перекладина
// разрывается в центре с белой вспышкой). Без зависимостей.
export const createDna = (): ModeRenderer => {
  const TWIST = (Math.PI * 2) / 10;  // ~10 пар на виток (B-DNA)
  const STEPS_ON_SCREEN = 15;        // видимых пар
  const BASES = [
    { hue: 350 },  // A — красно-розовый
    { hue: 45 },   // T — янтарный
    { hue: 140 },  // G — зелёный
    { hue: 205 },  // C — голубой
  ];
  // правила Чаргаффа: A-T, T-A, G-C, C-G
  const PAIRS = [[0, 1], [1, 0], [2, 3], [3, 2]];
  const electrons = Array.from({ length: 30 }, (_, i) => ({
    x: (i * 137) % 100 / 100,
    y: (i * 71) % 100 / 100,
    sp: 0.5 + (i * 37) % 10 / 8,
    drift: (i * 53) % 20 / 40 - 0.25,
  }));
  let pos = 0;    // позиция ленты (в парах)
  let spin = 0;   // вращение вокруг оси
  let lastT = -1;

  return (ctx, w, h, dpr, t, spectrum) => {
    const cx = w / 2;
    const unit = Math.min(w, h);
    const dt = lastT < 0 ? 16 : Math.min(64, t - lastT);
    lastT = t;
    const bass = spectrum.energy(0);
    const mid = spectrum.energy(1);
    const treble = spectrum.energy(2);

    pos += (0.004 + bass * 0.006) * dt;
    spin += (0.00016 + bass * 0.00028) * dt;

    ctx.clearRect(0, 0, w, h);

    const spacing = h / STEPS_ON_SCREEN;
    const frac = pos % 1;
    const baseIdx = Math.floor(pos);

    // наклон всей спирали ~8° для динамики
    ctx.save();
    ctx.translate(cx, h / 2);
    ctx.rotate(-0.14);
    ctx.translate(-cx, -h / 2);

    // электроны: плавающие точки с дрейфом, разгон верхами
    ctx.fillStyle = '#ffffff';
    for (const e of electrons) {
      const ey = ((e.y - t * 0.00003 * e.sp * (1 + treble)) % 1 + 1) % 1;
      const ex = (e.x + Math.sin(t * 0.0002 * e.sp) * 0.02 + e.drift + 1) % 1;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(ex * w, ey * h, 1.2 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // слои от задних к передним: глубина = sin(theta)
    type Layer = { depth: number; draw: () => void };
    const layers: Layer[] = [];

    const R = unit * 0.3 * (1 + bass * 0.25); // «дыхание» радиуса от баса

    for (let i = -1; i <= STEPS_ON_SCREEN + 1; i += 1) {
      const y = h - (i - frac) * spacing - spacing / 2;
      const idx = baseIdx + i;
      if (y < -spacing || y > h + spacing) continue;
      const theta = idx * TWIST + spin;
      const dx = Math.cos(theta) * R;
      const depth = Math.sin(theta);            // -1 зад ... +1 перед
      const pair = PAIRS[((idx % PAIRS.length) + PAIRS.length) % PAIRS.length];
      const band = ((idx % BANDS_) + BANDS_) % BANDS_;
      const v = Math.max(0.08, spectrum.read(band, BANDS_));

      // 3D: глубины двух концов пары зеркальны
      const depth2 = -depth;
      const size1 = 1 + depth * 0.45;
      const size2 = 1 + depth2 * 0.45;
      const alpha1 = 0.35 + (depth + 1) * 0.32;
      const alpha2 = 0.35 + (depth2 + 1) * 0.32;
      const x1 = cx + dx;
      const x2 = cx - dx;

      // волна «транскрипции»: ходит по экрану, расцепляет пары
      const wy = ((t * 0.00011) % 1.4 - 0.2) * h;
      const dw = Math.abs(y - wy) / (h * 0.16);
      const unzip = dw < 1 ? 1 - dw : 0;

      const c1 = `hsl(${BASES[pair[0]].hue} 85% ${55 + size1 * 8}%)`;
      const c2 = `hsl(${BASES[pair[1]].hue} 85% ${55 + size2 * 8}%)`;
      const ballR1 = unit * 0.021 * size1 * (1 + v * 0.7);
      const ballR2 = unit * 0.021 * size2 * (1 + v * 0.7);

      layers.push({
        depth,
        draw: () => {
          // перекладина; у волны — разрыв в центре (пары расцепляются)
          if (unzip > 0.05) {
            const gap = unzip * 0.3;
            ctx.lineWidth = Math.max(1, unit * 0.008);
            ctx.strokeStyle = `hsl(${BASES[pair[0]].hue} 90% 68% / ${alpha1})`;
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x1 + (x2 - x1) * (0.5 - gap), y);
            ctx.stroke();
            ctx.strokeStyle = `hsl(${BASES[pair[1]].hue} 90% 68% / ${alpha2})`;
            ctx.beginPath();
            ctx.moveTo(x2, y);
            ctx.lineTo(x2 + (x1 - x2) * (0.5 - gap), y);
            ctx.stroke();
          } else {
            const g = ctx.createLinearGradient(x1, y, x2, y);
            g.addColorStop(0, c1);
            g.addColorStop(1, c2);
            ctx.strokeStyle = g;
            ctx.globalAlpha = alpha1 * (0.55 + v * 0.45);
            ctx.lineWidth = Math.max(1, unit * 0.009);
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x2, y);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          // два нуклеотида: передний крупный и яркий, задний мелкий
          [[x1, c1, ballR1, alpha1], [x2, c2, ballR2, alpha2]].forEach((b) => {
            const [bx, col, br, al] = b as [number, string, number, number];
            ctx.fillStyle = col;
            ctx.globalAlpha = al;
            ctx.beginPath();
            ctx.arc(bx, y, br, 0, Math.PI * 2);
            ctx.fill();
            if (unzip > 0.1) {
              ctx.globalAlpha = al * unzip;
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(bx, y, br * 0.5, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.globalAlpha = 1;
          });
        },
      });

      // остовы: непрерывные линии между соседними парами (сегменты
      // с глубиной — дифференциал 3D: у передних сегментов толще/ярче)
      if (i > -1) {
        const thetaPrev = theta - TWIST;
        [0, Math.PI].forEach((off) => {
          const dA = Math.sin(theta + off);
          const dB = Math.sin(thetaPrev + off);
          const xA = cx + Math.cos(theta + off) * R;
          const xB = cx + Math.cos(thetaPrev + off) * R;
          const depthSeg = (dA + dB) / 2;
          const sizeAvg = 1 + depthSeg * 0.45;
          const alphaSeg = 0.3 + (depthSeg + 1) * 0.32;
          layers.push({
            depth: depthSeg,
            draw: () => {
              ctx.strokeStyle = `hsl(210 30% ${58 + mid * 24}% / ${alphaSeg})`;
              ctx.lineWidth = Math.max(1.2, unit * 0.009 * sizeAvg);
              ctx.beginPath();
              ctx.moveTo(xA, y);
              ctx.lineTo(xB, y + spacing);
              ctx.stroke();
            },
          });
        });
      }
    }

    layers.sort((a, b) => a.depth - b.depth);
    layers.forEach((l) => l.draw());
    ctx.restore();

    // лёгкое свечение оси от баса
    if (bass > 0.02) {
      const g = ctx.createRadialGradient(cx, h / 2, 0, cx, h / 2, unit * (0.25 + bass * 0.25));
      g.addColorStop(0, `hsl(205 60% 55% / ${bass * 0.14})`);
      g.addColorStop(1, 'hsl(205 60% 55% / 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  };
};


// «Океан»: подводная сцена — глубинный градиент, световые лучи от
// поверхности, косяк рыб (вертикальный «бобинг» = спектр по полосам),
// пузырьки и водоросли, качающиеся средними частотами. Бас — сила
// лучей и крупные пузыри.
export const createOcean = (): ModeRenderer => {
  const fish = Array.from({ length: 11 }, (_, i) => ({
    x: i / 10,             // 0..1 горизонтальный ход
    band: (i * 2) % BANDS_,
  }));
  const bubbles = Array.from({ length: 26 }, (_, i) => ({
    x: (i * 173) % 100 / 100,
    y: (i * 57) % 100 / 100,
    sp: 0.02 + (i * 41) % 30 / 400,
    r: 1 + (i * 13) % 7 / 3,
  }));
  const kelp = Array.from({ length: 6 }, (_, i) => ({
    x: 0.08 + i * 0.17,
    h: 0.22 + (i * 37) % 30 / 130,
  }));

  return (ctx, w, h, dpr, t, spectrum) => {
    const cx = w / 2;
    const dt = t < 100 ? 16 : 16;

    // фон: глубина — светлее сверху
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'hsl(200 70% 22%)');
    bg.addColorStop(0.5, 'hsl(210 75% 12%)');
    bg.addColorStop(1, 'hsl(215 80% 5%)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const bass = spectrum.energy(0);
    const mid = spectrum.energy(1);
    const treble = spectrum.energy(2);

    // световые лучи от поверхности
    for (let i = 0; i < 5; i += 1) {
      const sway = Math.sin(t * 0.00012 + i * 1.3) * w * 0.08;
      const bx = w * (0.15 + i * 0.18) + sway;
      const bw = w * (0.05 + (i % 3) * 0.02) * (1 + bass * 0.6);
      const g = ctx.createLinearGradient(bx, 0, bx, h * 0.85);
      g.addColorStop(0, `hsl(190 80% 70% / ${0.10 + bass * 0.1})`);
      g.addColorStop(1, 'hsl(190 80% 70% / 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - bw * 0.4, 0);
      ctx.lineTo(bx + bw * 0.4, 0);
      ctx.lineTo(bx + bw, h);
      ctx.lineTo(bx - bw, h);
      ctx.closePath();
      ctx.fill();
    }

    // дно
    ctx.fillStyle = 'hsl(215 45% 6%)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.quadraticCurveTo(w * 0.3, h - unit_(w, h) * 0.06, w * 0.55, h - unit_(w, h) * 0.02);
    ctx.quadraticCurveTo(w * 0.8, h + unit_(w, h) * 0.01, w, h - unit_(w, h) * 0.03);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // водоросли: качание средними
    for (const k of kelp) {
      const base = h - unit_(w, h) * 0.04;
      const kh = unit_(w, h) * k.h * (1 + mid * 0.3);
      const sway = Math.sin(t * 0.0006 + k.x * 9) * unit_(w, h) * (0.02 + mid * 0.03);
      ctx.strokeStyle = `hsl(150 55% ${16 + mid * 14}% / 0.9)`;
      ctx.lineWidth = unit_(w, h) * 0.012;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(k.x * w, base);
      ctx.quadraticCurveTo(k.x * w + sway * 0.4, base - kh * 0.55, k.x * w + sway, base - kh);
      ctx.stroke();
      // свечение кончиков полосой
      ctx.fillStyle = `hsl(150 70% 55% / ${0.3 + mid * 0.5})`;
      ctx.beginPath();
      ctx.arc(k.x * w + sway, base - kh, unit_(w, h) * 0.007, 0, Math.PI * 2);
      ctx.fill();
    }

    // косяк рыб: «бобинг» каждой рыбы — её полоса спектра
    const flow = (t * 0.00004 * (1 + mid * 2)) % 1.4 - 0.2;
    fish.forEach((f) => {
      const v = Math.max(0.05, spectrum.read(f.band, BANDS_));
      const fx = ((f.x - flow + 1) % 1.4 - 0.2) * w;
      const fy = h * (0.22 + (f.band / BANDS_) * 0.4) + Math.sin(t * 0.001 + f.x * 9) * unit_(w, h) * 0.02;
      const fw = unit_(w, h) * (0.035 + v * 0.03);
      const fh = fw * 0.42;
      const dir = flow > 0.6 ? 1 : 1; // направление хода
      ctx.fillStyle = `hsl(205 40% 55% / 0.75)`;
      ctx.beginPath();
      ctx.ellipse(fx, fy, fw, fh, 0, 0, Math.PI * 2);
      ctx.fill();
      // хвост
      ctx.beginPath();
      ctx.moveTo(fx - fw * 0.9, fy);
      ctx.lineTo(fx - fw * 1.5, fy - fh * 0.8);
      ctx.lineTo(fx - fw * 1.5, fy + fh * 0.8);
      ctx.closePath();
      ctx.fill();
      // глаз
      ctx.fillStyle = 'hsl(200 60% 85%)';
      ctx.beginPath();
      ctx.arc(fx + fw * 0.55, fy - fh * 0.15, Math.max(1, fw * 0.09), 0, Math.PI * 2);
      ctx.fill();
    });

    // пузырьки: скорость — верха, размер — бас
    ctx.strokeStyle = 'hsl(190 70% 80% / 0.5)';
    bubbles.forEach((b, i) => {
      b.y -= b.sp * dt * 0.06 * (1 + treble * 2);
      if (b.y < -0.05) { b.y = 1.05; b.x = (i * 173 + Math.floor(t / 700) * 7) % 100 / 100; }
      const bx = (b.x + Math.sin(t * 0.0008 + i) * 0.012) * w;
      const by = b.y * h;
      const br = (b.r + bass * 2.2) * unit_(w, h) * 0.005;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();
    });
  };
};

// «Космос»: туманности, звёзды с мерцанием, планета с атмосферой;
// спектр — кольцо астероидов вокруг планеты (псевдо-Сатурн),
// метеоры на верхах, бас — пульс атмосферы.
export const createSpace = (): ModeRenderer => {
  const ringStars = Array.from({ length: 60 }, (_, i) => ({
    a: (i / 60) * Math.PI * 2,
    band: i % BANDS_,
  }));
  const stars = Array.from({ length: 90 }, (_, i) => ({
    x: (i * 173) % 100 / 100,
    y: (i * 71) % 100 / 100,
    ph: (i * 97) % 628 / 100,
    sz: 0.5 + (i * 13) % 10 / 8,
  }));
  const meteors: Array<{ x: number; y: number; vx: number; vy: number; life: number }> = [];
  let lastMeteor = 0;
  let lastT = -1;

  return (ctx, w, h, dpr, t, spectrum) => {
    const dt = lastT < 0 ? 16 : Math.min(64, t - lastT);
    lastT = t;
    ctx.fillStyle = 'hsl(240 45% 3%)';
    ctx.fillRect(0, 0, w, h);
    const bass = spectrum.energy(0);
    const mid = spectrum.energy(1);
    const treble = spectrum.energy(2);

    // туманности: медленно дрейфующие облака
    const nebulas = [
      { x: 0.25, y: 0.3, hue: 275, r: 0.5 },
      { x: 0.75, y: 0.55, hue: 190, r: 0.42 },
      { x: 0.55, y: 0.15, hue: 320, r: 0.35 },
    ];
    nebulas.forEach((n, i) => {
      const nx = (n.x + Math.sin(t * 0.00004 + i * 2) * 0.03) * w;
      const ny = (n.y + Math.cos(t * 0.00005 + i) * 0.02) * h;
      const nr = unit_(w, h) * n.r * (1 + mid * 0.25);
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      g.addColorStop(0, `hsl(${n.hue} 70% 50% / ${0.05 + mid * 0.06})`);
      g.addColorStop(1, `hsl(${n.hue} 70% 50% / 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });

    // звёзды с мерцанием
    stars.forEach((s) => {
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 0.001 + s.ph));
      ctx.globalAlpha = tw;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.sz * (w / 900) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // планета
    const px = w * 0.4;
    const py = h * 0.62;
    const pr = unit_(w, h) * (0.16 + bass * 0.02);
    // атмосфера
    const atm = ctx.createRadialGradient(px, py, pr * 0.9, px, py, pr * 1.35);
    atm.addColorStop(0, `hsl(205 80% 60% / ${0.25 + bass * 0.2})`);
    atm.addColorStop(1, 'hsl(205 80% 60% / 0)');
    ctx.fillStyle = atm;
    ctx.beginPath();
    ctx.arc(px, py, pr * 1.35, 0, Math.PI * 2);
    ctx.fill();
    // сфера
    const pg = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, 'hsl(215 65% 55%)');
    pg.addColorStop(0.7, 'hsl(230 60% 28%)');
    pg.addColorStop(1, 'hsl(235 60% 12%)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    // кольцо спектра (псевдо-Сатурн): 60 астероидов-полос
    const ringR = pr * 1.7;
    const spin = t * 0.0001;
    for (const rs of ringStars) {
      const a = rs.a + spin;
      const v = Math.max(0.05, spectrum.read(rs.band, BANDS_));
      // эллипс: rx = ringR, ry = ringR * 0.32 (ракурс)
      const ex = px + Math.cos(a) * ringR * 1.15;
      const ey = py + Math.sin(a) * ringR * 0.34;
      // задняя половина — за планетой (рисуем только переднюю, заднюю до планеты)
      const front = Math.sin(a) > 0;
      if (!front) continue;
      const hgt = unit_(w, h) * 0.05 * v;
      ctx.fillStyle = `hsl(${(rs.band / BANDS_) * 300} 80% 60% / 0.85)`;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a);
      ctx.fillRect(-hgt * 0.1, -hgt * 0.5, hgt, Math.max(2, hgt * 0.35));
      ctx.restore();
    }

    // метеоры: спавн на верхах
    if (treble > 0.45 && t - lastMeteor > 900) {
      meteors.push({ x: Math.random() * w, y: -10, vx: w * 0.0004 * (Math.random() > 0.5 ? 1 : -1), vy: h * 0.00045, life: 1 });
      lastMeteor = t;
    }
    for (let i = meteors.length - 1; i >= 0; i -= 1) {
      const m = meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt * 0.0012;
      if (m.life <= 0) meteors.splice(i, 1);
      const g = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 90, m.y - m.vy * 90);
      g.addColorStop(0, `hsl(200 80% 85% / ${m.life})`);
      g.addColorStop(1, 'hsl(200 80% 85% / 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - m.vx * 90, m.y - m.vy * 90);
      ctx.stroke();
    }

    // задняя половина кольца — рисуется ПОВЕРХ планеты для иллюзии?
    // нет: рисуем заднюю половину ДО планеты, переднюю — после
    ctx.globalAlpha = 1;
  };
};

// «Насекомый мир»: ночной луг — светлячки (мерцают, яркость по полосам),
// качающаяся трава (средние), две бабочки с машущими крыльями (размах
// от баса); лунный градиент.
export const createInsects = (): ModeRenderer => {
  const flies = Array.from({ length: 22 }, (_, i) => ({
    x: (i * 137) % 100 / 100,
    y: (i * 71) % 100 / 100,
    ph: (i * 97) % 628 / 100,
    band: i % BANDS_,
    sp: 0.5 + (i * 31) % 10 / 8,
  }));
  const grass = Array.from({ length: 34 }, (_, i) => ({
    x: (i * 173 + 7) % 100 / 100,
    h: 0.10 + (i * 41) % 30 / 160,
  }));
  const butterflies = [
    { x: 0.2, y: 0.4, sp: 1, hue: 45 },
    { x: 0.7, y: 0.55, sp: 0.8, hue: 300 },
  ];

  return (ctx, w, h, dpr, t, spectrum) => {
    // ночной луг
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'hsl(230 40% 8%)');
    bg.addColorStop(0.7, 'hsl(235 45% 6%)');
    bg.addColorStop(1, 'hsl(240 50% 4%)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const bass = spectrum.energy(0);
    const mid = spectrum.energy(1);
    const treble = spectrum.energy(2);

    // луна
    ctx.fillStyle = 'hsl(50 60% 90% / 0.9)';
    ctx.beginPath();
    ctx.arc(w * 0.82, h * 0.16, unit_(w, h) * 0.05, 0, Math.PI * 2);
    ctx.fill();
    const mo = ctx.createRadialGradient(w * 0.82, h * 0.16, 0, w * 0.82, h * 0.16, unit_(w, h) * 0.13);
    mo.addColorStop(0, 'hsl(50 60% 90% / 0.25)');
    mo.addColorStop(1, 'hsl(50 60% 90% / 0)');
    ctx.fillStyle = mo;
    ctx.fillRect(0, 0, w, h);

    // светлячки: блуждают, мерцают по своим полосам
    flies.forEach((f, i) => {
      const blink = Math.max(0, Math.sin(t * 0.002 * f.sp + f.ph));
      const v = Math.max(0.05, spectrum.read(f.band, BANDS_));
      const fx = (f.x + Math.sin(t * 0.0004 * f.sp + f.ph) * 0.05) * w;
      const fy = (f.y + Math.cos(t * 0.0005 * f.sp + f.ph * 1.3) * 0.05) * (h * 0.72);
      const glow = (blink * 0.6 + v * 0.4) * (0.4 + treble * 0.6);
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, unit_(w, h) * (0.012 + v * 0.01));
      g.addColorStop(0, `hsl(70 90% 70% / ${Math.min(1, glow)})`);
      g.addColorStop(1, 'hsl(70 90% 60% / 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy, unit_(w, h) * (0.012 + v * 0.012), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `hsl(70 95% 80% / ${Math.min(1, glow * 1.2)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, unit_(w, h) * 0.003, 0, Math.PI * 2);
      ctx.fill();
    });

    // две бабочки: вид сверху, 4 крыла с масштабом от взмаха,
    // лиссажу-траектория; размах подстёгивается басом
    butterflies.forEach((bf, i) => {
      const bx = (0.5 + Math.sin(t * 0.00017 * bf.sp + i * 2.4) * 0.34) * w;
      const by = (0.42 + Math.sin(t * 0.00023 * bf.sp + i * 1.1) * 0.24) * h * 0.8;
      const flap = Math.sin(t * 0.014 * (1 + bass * 0.6));   // -1..1
      const wingScale = 0.3 + Math.abs(flap) * 0.7;          // 0.3..1
      const dir = Math.cos(t * 0.00017 * bf.sp + i * 2.4) > 0 ? 1 : -1;
      const sz = unit_(w, h) * 0.036;

      // усики
      ctx.strokeStyle = `hsl(${bf.hue} 30% 30%)`;
      ctx.lineWidth = Math.max(1, sz * 0.03);
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.moveTo(bx, by - sz * 0.45);
        ctx.lineTo(bx + s * sz * 0.22, by - sz * 0.8);
        ctx.stroke();
      });
      // тело
      ctx.fillStyle = `hsl(${bf.hue} 35% 22%)`;
      ctx.beginPath();
      ctx.ellipse(bx, by, sz * 0.09, sz * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // крылья: передние (большие) и задние (меньшие), ширина = взмаху
      [[-1, -0.45, 0], [1, -0.45, 0], [-1, 0.5, 28], [1, 0.5, 28]].forEach((cfg) => {
        const [sx, sy, hueOff] = cfg as [number, number, number];
        const wx = bx + sx * sz * 0.62 * wingScale * dir;
        const wy = by + sy * sz * 0.5;
        const wr = sz * 0.68 * wingScale;
        const hr = sz * (sy < 0 ? 0.48 : 0.38) * (0.7 + wingScale * 0.3);
        ctx.fillStyle = `hsl(${bf.hue + hueOff} 85% 60% / 0.92)`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, wr, hr, sy * 0.35 * sx, 0, Math.PI * 2);
        ctx.fill();
        // светлое пятно
        ctx.fillStyle = `hsl(${bf.hue + hueOff + 25} 90% 78% / 0.75)`;
        ctx.beginPath();
        ctx.arc(wx + sx * sz * 0.06 * dir, wy - sy * sz * 0.1, hr * 0.42, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    // трава: качание средними
    grass.forEach((g2, i) => {
      const base = h + 2;
      const gh = unit_(w, h) * g2.h * (1 + mid * 0.5);
      const sway = Math.sin(t * 0.0007 + i * 1.7) * unit_(w, h) * (0.015 + mid * 0.03);
      ctx.strokeStyle = `hsl(130 45% ${8 + mid * 10}% / 0.95)`;
      ctx.lineWidth = unit_(w, h) * 0.006;
      ctx.beginPath();
      ctx.moveTo(g2.x * w, base);
      ctx.quadraticCurveTo(g2.x * w + sway * 0.3, base - gh * 0.6, g2.x * w + sway, base - gh);
      ctx.stroke();
    });
  };
};


const unit_ = (w: number, h: number): number => Math.min(w, h);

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
