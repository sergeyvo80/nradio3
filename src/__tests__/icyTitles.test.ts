// ICY-парсер: машина состояний байтового потока
import { createIcyMetaParser, trackTitlesSupported, trackSourceMode } from '../api/icyTitles';
import StationInterface from '@/types/StationInterface';

const station = (stream: string): StationInterface => ({
  slug: 'x',
  title: 'X',
  dateAdded: '',
  dateUpdated: '',
  bitrate: '128',
  tags: [],
  stream,
});

describe('trackSourceMode', () => {
  it('icy-список: 1.FM — icy', () => {
    expect(trackSourceMode(station('https://strm112.1.fm/dance_mobile_mp3'))).toBe('icy');
  });
  it('somafm-стрим — somafm', () => {
    expect(trackSourceMode(station('https://ice6.somafm.com/groovesalad-128-mp3'))).toBe('somafm');
  });
  it('hirschmilch xfer — status (icecast stats)', () => {
    expect(trackSourceMode(station('https://xfer.hirschmilch.de:8001/progressive.mp3'))).toBe('status');
  });
  it('неизвестный поток — none (названий нет)', () => {
    expect(trackSourceMode(station('https://stream-relay-geo.ntslive.net/stream'))).toBe('none');
  });
  it('icy-fixed: technobase-семья; infomaniak/airtime/fluxfm/brokenbeats — none', () => {
    expect(trackSourceMode(station('https://listen.technobase.fm/tunein-mp3'))).toBe('icy-fixed');
    expect(trackSourceMode(station('https://listen.housetime.fm/tunein-mp3'))).toBe('icy-fixed');
    expect(trackSourceMode(station('https://tsfjazz.ice.infomaniak.ch/tsfjazz-high.mp3'))).toBe('none');
    expect(trackSourceMode(station('https://streams.fluxfm.de/FluxFM/mp3-320/stream/'))).toBe('none');
    expect(trackSourceMode(station('https://stream.brokenbeats.net/tune'))).toBe('none');
    expect(trackSourceMode(station('https://chill.out.airtime.pro/chill_a'))).toBe('none');
  });
  it('trackTitlesSupported: somafm да, nts нет', () => {
    expect(trackTitlesSupported(station('https://ice6.somafm.com/poptron-128-mp3'))).toBe(true);
    expect(trackTitlesSupported(station('https://stream-relay-geo.ntslive.net/stream'))).toBe(false);
  });
});

describe('createIcyMetaParser', () => {
  const chunk = (arr: number[]): Uint8Array => new Uint8Array(arr);
  const audio = (n: number, fill = 0x11): number[] => Array.from({ length: n }, () => fill);

  const metaBlock = (title: string): { len: number; bytes: number[] } => {
    const text = `StreamTitle='${title}';`;
    const bytes = Array.from(text).map((c) => c.charCodeAt(0));
    const padded = Math.ceil((bytes.length + 1) / 16) * 16; // +1 на нуль-терминатор
    bytes.push(0);
    while (bytes.length < padded) bytes.push(0x20);
    return { len: padded / 16, bytes };
  };

  it('извлекает заголовок из целого блока внутри одного чанка', () => {
    const titles: string[] = [];
    const p = createIcyMetaParser(16, (t) => titles.push(t));
    const { len, bytes } = metaBlock('Artist - Song');
    // 16 байт аудио + байт длины + блок метадаты
    p.push(chunk([...audio(16), len, ...bytes]));
    expect(titles).toEqual(['Artist - Song']);
  });

  it('работает при разрезании потока на мелкие чанки по границам блоков', () => {
    const titles: string[] = [];
    const p = createIcyMetaParser(16, (t) => titles.push(t));
    const { len, bytes } = metaBlock('Split Title');
    const stream = [...audio(16), len, ...bytes, ...audio(16), len, ...bytes];
    // скармливаем по 3 байта
    for (let i = 0; i < stream.length; i += 3) {
      p.push(chunk(stream.slice(i, i + 3)));
    }
    expect(titles).toEqual(['Split Title', 'Split Title']);
  });

  it('пустой блок метадаты (len=0) не даёт заголовка', () => {
    const titles: string[] = [];
    const p = createIcyMetaParser(16, (t) => titles.push(t));
    p.push(chunk([...audio(16), 0, ...audio(16), 0]));
    expect(titles).toEqual([]);
  });

  it('экранированные кавычки в названии разворачиваются', () => {
    const titles: string[] = [];
    const p = createIcyMetaParser(16, (t) => titles.push(t));
    const { len, bytes } = metaBlock("Rockin\\' Horse");
    p.push(chunk([...audio(16), len, ...bytes]));
    expect(titles).toEqual(["Rockin' Horse"]);
  });

  it('два разных блока подряд дают два разных заголовка (живое обновление)', () => {
    const titles: string[] = [];
    const p = createIcyMetaParser(16, (t) => titles.push(t));
    const b1 = metaBlock('Song One');
    const b2 = metaBlock('Song Two');
    p.push(chunk([...audio(16), b1.len, ...b1.bytes]));
    p.push(chunk([...audio(16), b2.len, ...b2.bytes]));
    expect(titles).toEqual(['Song One', 'Song Two']);
  });
});
