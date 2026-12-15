import { STEPS, type Step } from './modes';

// Шаг визуализации — общий для всех инстансов (шапка и панель станции):
// клик по любому из них циклит режим синхронно в обоих. Выбор переживает
// перезагрузку (localStorage('vizStep') — как listSort/sectionsCollapsed).
const KEY = 'vizStep';

const load = (): Step => {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const found = STEPS.find((s) => s.mode === saved);
      if (found) return found;
    }
  } catch { /* приватный режим */ }
  return STEPS[0];
};

let step: Step = load();
const listeners = new Set<() => void>();

export const getStep = (): Step => step;

// при гидрации — всегда стартовый шаг (совпадение с SSR-HTML);
// реальный клиентский выбор подключается сразу после монтирования
export const getServerStep = (): Step => STEPS[0];

export const cycleStep = (): void => {
  step = STEPS[(STEPS.indexOf(step) + 1) % STEPS.length];
  try {
    localStorage.setItem(KEY, step.mode);
  } catch { /* приватный режим */ }
  listeners.forEach((l) => l());
};

export const subscribeStep = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
