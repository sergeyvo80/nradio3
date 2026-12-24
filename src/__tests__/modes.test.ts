// Порядок режимов визуализатора: 3D-туннель — второй в цикле
import { MODES, STEPS } from '../components/Visualizer/modes';

describe('STEPS визуализатора', () => {
  it('3D-туннель — второй шаг цикла', () => {
    expect(STEPS[0].mode).toBe('treewave');
    expect(STEPS[1].mode).toBe('dna');
    expect(STEPS[2].mode).toBe('tree');
  });

  it('все режимы присутствуют; единственный дубль — wave (моно+цвет)', () => {
    const modes = STEPS.map((s) => s.mode);
    const dupes = modes.filter((m, i) => modes.indexOf(m) !== i);
    expect(dupes).toEqual(['wave']);
    MODES.forEach((m) => expect(modes).toContain(m));
  });

  it('цикл замкнут: шаги перекрывают все MODES без пропусков', () => {
    // каждый режим MODES должен встречаться в STEPS минимум один раз
    MODES.forEach((m) => expect(STEPS.some((s) => s.mode === m)).toBe(true));
  });
});
