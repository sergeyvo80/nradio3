import '@testing-library/jest-dom';
import getStationSource from '../utils/getStationSource';
import findStationBySlug from '../utils/findStationBySlug';
import StationInterface from '@/types/StationInterface';

const mk = (title: string): StationInterface => ({
  slug: title.toLowerCase().replace(/\W+/g, '-'),
  title,
  dateAdded: '',
  dateUpdated: '',
  bitrate: '128',
  tags: [],
  stream: 'https://example.com/stream',
});

describe('getStationSource', () => {
  it('достаёт источник из скобок названия', () => {
    expect(getStationSource(mk('Groove Salad [SomaFM]'))).toBe('SomaFM');
    expect(getStationSource(mk('Techno [Hirschmilch]'))).toBe('Hirschmilch');
  });

  it('без скобок — local', () => {
    expect(getStationSource(mk('Моя станция'))).toBe('local');
    expect(getStationSource(mk('Radio'))).toBe('local');
  });

  it('скобки не в конце не считаются источником', () => {
    expect(getStationSource(mk('[Дубль] Название'))).toBe('local');
  });
});

describe('findStationBySlug', () => {
  it('находит станцию каталога по slug', () => {
    const found = findStationBySlug('groove-salad-soma-fm');
    expect(found.slug).toBe('groove-salad-soma-fm');
  });

  it('неизвестный slug — стартовая станция (для SSG-метаданных)', () => {
    const fallback = findStationBySlug('no-such-station');
    expect(fallback.slug).toBe('groove-salad-soma-fm');
  });
});
