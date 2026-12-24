// ICY-метаданные: названия треков из аудиопотока (StreamTitle).
// Работает ТОЛЬКО на потоках с полным CORS-согласием: fetch обязан
// отправить нестандартный заголовок Icy-MetaData: 1 (иначе сервер не
// вставляет блоки метадаты вовсе), что требует успешного preflight
// OPTIONS. Список поддерживаемых потоков зафиксирован живым автопробом
// (см. SUPPORTED_STREAMS); на остальных названий из браузера не достать.
import StationInterface from '@/types/StationInterface';

// потоки, где preflight разрешает icy-metadata и ответ отдаёт
// icy-metaint через Access-Control-Expose-Headers (проверено 22.12.2026)
const SUPPORTED_STREAMS: ReadonlySet<string> = new Set([
  'https://goa-base.stream.laut.fm/goa-base?ref=radiodns',
  'https://stream.radioparadise.com/global-128',
  'https://stream.radioparadise.com/rock-128',
  'https://stream.radioparadise.com/mellow-128',
  'https://strm112.1.fm/country_mobile_mp3',
  'https://strm112.1.fm/top40_mobile_mp3',
  'https://strm112.1.fm/baroque_mobile_mp3',
  'https://strm112.1.fm/reggaeton_mobile_mp3',
  'https://icecast.omroep.nl/3fm-bb-mp3',
  'https://media-ssl.musicradio.com/ClassicFMMP3',
  'https://strm112.1.fm/club_mobile_mp3',
  'https://stream-ice.radionz.co.nz/concert.mp3',
  'https://s1-webradio.rockantenne.de/rockantenne/stream/mp3',
  'https://media-ssl.musicradio.com/RadioXUKMP3',
  'https://media-ssl.musicradio.com/RadioX90sMP3',
  'https://media-ssl.musicradio.com/CapitalMP3',
  'https://media-ssl.musicradio.com/CapitalDanceMP3',
  'https://stream.radioparadise.com/aac-320',
  'https://stream.radioparadise.com/beyond-128',
  'https://listen.181fm.com/181-blues_128k.mp3',
  'https://listen.181fm.com/181-vibe_128k.mp3',
  'https://listen.181fm.com/181-eagle_128k.mp3',
  'https://listen.181fm.com/181-soul_128k.mp3',
  'https://listen.181fm.com/181-goodtime_128k.mp3',
  'https://listen.181fm.com/181-oldschool_128k.mp3',
  'https://strm112.1.fm/blues_mobile_mp3',
  'https://strm112.1.fm/dance_mobile_mp3',
  'https://listen.181fm.com/181-technoclub_128k.mp3',
]);

/** поток поддерживает названия треков? (по URL из карточки станции) */
export const icyTitlesSupported = (station: StationInterface): boolean =>
  SUPPORTED_STREAMS.has(station.stream);

export interface IcyMetaParser {
  /** скормить очередной кусок байтового потока */
  push: (bytes: Uint8Array) => void;
}

/**
 * Машина состояний байтового потока ICY: каждые metaint байт аудио идёт
 * байт-длина метадаты (шаг 16 байт) и сама метадата. Чистая функция —
 * покрывается юнит-тестами без сети.
 */
export const createIcyMetaParser = (
  metaint: number,
  onTitle: (title: string) => void,
): IcyMetaParser => {
  let audioLeft = metaint;
  let metaLenLeft = 0;
  let metaBuf: number[] = [];

  return {
    push: (bytes: Uint8Array) => {
      for (const byte of bytes) {
        if (metaLenLeft > 0) {
          metaBuf.push(byte);
          metaLenLeft -= 1;
          if (metaLenLeft === 0) {
            const text = new TextDecoder().decode(new Uint8Array(metaBuf));
            metaBuf = [];
            const m = text.match(/StreamTitle='((?:[^'\\]|\\.)*)'/);
            if (m && m[1]) onTitle(m[1].replace(/\\'/g, "'"));
          }
        } else if (audioLeft > 0) {
          audioLeft -= 1;
        } else {
          // байт-длина метадаты; пустой блок (0) — сразу снова аудио
          metaLenLeft = byte * 16;
          audioLeft = metaint;
        }
      }
    },
  };
};

/** соединение-читалка метаданных: независимый fetch к потоку */
export const startIcyTitleReader = (
  url: string,
  onTitle: (title: string) => void,
): { abort: () => void } => {
  const controller = new AbortController();

  (async () => {
    try {
      const resp = await fetch(url, {
        headers: { 'Icy-MetaData': '1' },
        signal: controller.signal,
      });
      const metaint = Number(resp.headers.get('icy-metaint') || 0);
      if (!metaint || !resp.body) return;
      const reader = resp.body.getReader();
      const parser = createIcyMetaParser(metaint, onTitle);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) parser.push(value);
      }
    } catch {
      // abort или сеть — тихо; названия просто не приходят
    }
  })();

  return { abort: () => controller.abort() };
};
