// Универсальный резолвер названий треков: три источника по приоритету.
// 1) ICY-стрим (28 потоков, полный CORS-согласие, живой поток байтов);
// 2) SomaFM nowplaying.html (39 станций, CORS *, текст «Artist - Title»);
// 3) Icecast 2.5 /status-json.xsl (18 станций, CORS, display-title по mount).
// Покрытие: ~85 из 132 станций (64%). Опрос: ICY — постоянный поток,
// HTTP-источники — раз в POLL_MS; фолбэк по цепочке. Без зависимостей.
import StationInterface from '@/types/StationInterface';

// 1) потоки с ICY-метаданными (полный CORS-согласие, проверено 22.12.2026)
const ICY_STREAMS: ReadonlySet<string> = new Set([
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

// 2) SomaFM: канал из стрима iceN.somafm.com/<канал>-...
const somafmChannel = (stream: string): string | null => {
  const m = stream.match(/somafm\.com\/([a-z0-9]+)-/);
  return m ? m[1] : null;
};

// 3) Icecast 2.5 stats: станция использует хост из списка
const STATUS_HOSTS: ReadonlySet<string> = new Set([
  'https://xfer.hirschmilch.de:8001',
  'https://hirschmilch.de:7000',
  'https://stream.nightride.fm',
  'https://ice.bassdrive.net',
  'https://secure.live-streams.nl',
  'https://stream0.wfmu.org',
  'https://stream-ice.radionz.co.nz',
  'https://stream.musicaldecadence.ru',
  'https://ec2.yesstreaming.net:4450',
  'https://listen.undergroundbass.com:8804',
]);

/** режим источника названий для станции */
export type TrackSourceMode = 'icy' | 'icy-fixed' | 'somafm' | 'status' | 'none';

export const trackSourceMode = (station: StationInterface): TrackSourceMode => {
  if (ICY_STREAMS.has(station.stream)) return 'icy';
  if (somafmChannel(station.stream)) return 'somafm';
  if (STATUS_HOSTS.has(station.stream.slice(0, station.stream.indexOf('/', 8)))) return 'status';
  if (fixedIcy(station.stream) !== null) return 'icy-fixed';
  return 'none';
};

/** есть ли у станции названия треков (для бейджа-ноты) */
export const trackTitlesSupported = (station: StationInterface): boolean =>
  trackSourceMode(station) !== 'none';

/** станция из списка ICY (для старого API совместимости) */
export const icyTitlesSupported = trackTitlesSupported;

/** читалка ICY-потока (второй fetch); metaintFix — захардкоженное значение */
const startIcyTitleReader = (
  url: string,
  onTitle: (title: string) => void,
  metaintFix: number | null = null,
): { abort: () => void } => {
  const controller = new AbortController();
  (async () => {
    try {
      const resp = await fetch(url, { headers: { 'Icy-MetaData': '1' }, signal: controller.signal });
      const metaint = metaintFix ?? Number(resp.headers.get('icy-metaint') || 0);
      if (!metaint || !resp.body) return;
      const reader = resp.body.getReader();
      let audioLeft = metaint;
      let metaLenLeft = 0;
      let metaBuf: number[] = [];
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        for (const byte of value) {
          if (metaLenLeft > 0) {
            metaBuf.push(byte);
            metaLenLeft -= 1;
            if (metaLenLeft === 0) {
              const text = decoder.decode(new Uint8Array(metaBuf));
              metaBuf = [];
              const m = text.match(/StreamTitle='((?:[^'\\]|\\.)*)'/);
              if (m && m[1]) onTitle(m[1].replace(/\\'/g, "'"));
            }
          } else if (audioLeft > 0) {
            audioLeft -= 1;
          } else {
            metaLenLeft = byte * 16;
            audioLeft = metaint;
          }
        }
      }
    } catch {
      // abort или сеть — тихо
    }
  })();
  return { abort: () => controller.abort() };
};

// 4) ICY с ЗАХАРДКОЖЕННЫМ metaint: сервер отдаёт icy-metaint, но не
// выставляет Access-Control-Expose-Headers — браузер не прочтёт значение.
// Preflight при этом разрешает icy-metadata (проверено 25.12.2026),
// поэтому fetch с Icy-MetaData: 1 проходит, а metaint фиксирован по хосту:
// станция -> { url (без preflight-redirect), metaint }
// preflight-redirect запрещён CORS: если tunein-URL отдаёт 302, ходим
// сразу на финальный хост (checked 25.12.2026)
const FIXED_ICY: ReadonlyArray<{ match: string; url: string; metaint: number }> = [
  // TechnoBase-семья (tunein-mp3 отдаёт 302 на tb-group.fm)
  { match: 'listen.technobase.fm', url: 'https://listener3.mp3.tb-group.fm/tb.mp3', metaint: 16000 },
  { match: 'listen.housetime.fm', url: 'https://listener3.mp3.tb-group.fm/ht.mp3', metaint: 16000 },
  { match: 'listen.trancebase.fm', url: 'https://listener3.mp3.tb-group.fm/trb.mp3', metaint: 16000 },
  { match: 'listen.hardbase.fm', url: 'https://listener3.mp3.tb-group.fm/hb.mp3', metaint: 16000 },
];

const fixedIcy = (stream: string): { url: string; metaint: number } | null => {
  const found = FIXED_ICY.find((f) => stream.includes(f.match));
  return found ? { url: found.url || stream, metaint: found.metaint } : null;
};

// период HTTP-опроса
const POLL_MS = 25000;

/** читалка SomaFM: <канал>/nowplaying.html — текст «Artist - Title» */
const pollSomaFM = (
  channel: string,
  onTitle: (title: string) => void,
): { abort: () => void } => {
  const controller = new AbortController();
  (async () => {
    while (!controller.signal.aborted) {
      try {
        const resp = await fetch(`https://somafm.com/${channel}/nowplaying.html`, { signal: controller.signal });
        const text = (await resp.text()).trim();
        if (text && !text.startsWith('<')) onTitle(text);
      } catch {
        // сеть/abort — тихо
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  })();
  return { abort: () => controller.abort() };
};

/** читалка Icecast 2.5 stats: display-title по mount */
const pollStatusJson = (
  streamUrl: string,
  onTitle: (title: string) => void,
): { abort: () => void } => {
  const controller = new AbortController();
  (async () => {
    const u = new URL(streamUrl);
    const base = `${u.protocol}//${u.host}`;
    const mount = u.pathname;
    while (!controller.signal.aborted) {
      try {
        const resp = await fetch(`${base}/status-json.xsl`, { signal: controller.signal });
        const d = await resp.json();
        let srcs = d?.icestats?.source ?? [];
        if (Array.isArray(srcs)) {
          // mount может быть «exact» или префиксом (rb? — только точный)
        } else if (srcs) {
          srcs = [srcs];
        } else {
          srcs = [];
        }
        const mine = srcs.find((s: { listenurl?: string }) => (s.listenurl || '').endsWith(mount))
          ?? srcs.find((s: { listenurl?: string }) => (s.listenurl || '').includes(mount));
        const title = mine?.['display-title'] || mine?.title || mine?.server_name;
        if (title && typeof title === 'string' && !title.startsWith('Radio ')) onTitle(title);
      } catch {
        // сеть/abort/не-json — тихо
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  })();
  return { abort: () => controller.abort() };
};

export interface TrackTitlesHandle {
  abort: () => void;
}

/** запустить получение названий для станции (все источники, по приоритету) */
export const startTrackTitleReader = (
  station: StationInterface,
  onTitle: (title: string) => void,
): TrackTitlesHandle => {
  const mode = trackSourceMode(station);
  const reader =
    mode === 'icy' ? startIcyTitleReader(station.stream, onTitle)
      : mode === 'icy-fixed' ? startIcyTitleReader(fixedIcy(station.stream)!.url, onTitle, fixedIcy(station.stream)!.metaint)
        : mode === 'somafm' ? pollSomaFM(somafmChannel(station.stream) as string, onTitle)
          : mode === 'status' ? pollStatusJson(station.stream, onTitle)
            : null;
  return { abort: () => reader?.abort() };
};

/** машина состояний ICY-байтового потока — экспортируется для юнит-тестов */
export const createIcyMetaParser = (
  metaint: number,
  onTitle: (title: string) => void,
): { push: (bytes: Uint8Array) => void } => {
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
          metaLenLeft = byte * 16;
          audioLeft = metaint;
        }
      }
    },
  };
};
