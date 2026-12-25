'use client';

import React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import NRadio from '@/components/NRadio/NRadio';
import StationInterface from '@/types/StationInterface';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import useStations from '@/hooks/useStations';
import stationDataRaw from '@/data/station.json';
import NewStationInterface from '@/types/NewStationInterface';
import { META_TITLE } from '@/constants/meta';
import { getDisplayTitle } from '@/utils/getStationSource';
import { initTheme } from '@/theme/theme';
import { hideSplash } from '@/api/splash';
import { clearListeningFlag, recordPlay, startPlayTimer, stopPlayTimer, tickPlayTimer } from '@/api/playStats';
import { startTrackTitleReader, trackTitlesSupported } from '@/api/icyTitles';
import { getVisualizerAudio, resumeVisualizer, probeCorsStream, visualizerContextState, isAnalyserSilent } from '@/api/visualizerEngine';

const LAST_STATION_KEY = 'lastStation';

// слаг станции из адреса: новый формат пути (/station/<слаг>) или
// старые поделённые ссылки (?station=<слаг>)
const slugFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname;
  const match = path.match(/^\/station\/([^/?]+)/);
  if (match) return decodeURIComponent(match[1]);
  return new URLSearchParams(window.location.search).get('station');
};

// стартовая станция-фолбэк: json без служебных полей и с числовым bitrate,
// поэтому приводим к рантайм-типу станции (как findStationBySlug)
const stationData = stationDataRaw as unknown as StationInterface;

const player = typeof Audio !== 'undefined' ? new Audio() : undefined;

// элемент, на котором играем сейчас: «визуализаторный» (CORS-потоки,
// через Web Audio) или обычный player (остальные - напрямую)
let currentPlayer: HTMLAudioElement | undefined = player;

// потоки, у которых Web Audio граф молчит (контекст suspended и т.п.) -
// играем их сразу напрямую, без 4-секундного ожидания страховки
const silentRoutedStreams = new Set<string>();

interface Props {
  slug: string
}

const NRadioContainer = ({ slug }: Props) => {
  const {
    stations,
    likeMutate,
    newStationMutate,
    deleteStationMutate,
  } = useStations();

  // PWA/serverless: активная станция живёт в клиентском состоянии,
  // переключение — без обращения к серверу (важно для офлайна);
  // серверный prop slug — только стартовое значение (SSR/ прямой заход по ссылке)
  const [activeSlug, setActiveSlug] = useState<string>(slug);
  // поисковый запрос из шапки (фильтр списков: название/теги/радио)
  const [searchQuery, setSearchQuery] = useState('');
  const [station, setStation] = useState<StationInterface>(() =>
    stations.find((station: StationInterface) => station.slug === slug) || stationData
  );
  const [playerState, setPlayerState] = useState<PlayerStateEnum>(PlayerStateEnum.Paused);
  const [error, setError] = useState<string>();

  // номер актуального запуска воспроизведения. Любой новый play()/pause()
  // и смена станции делают предыдущий асинхронный запуск (CORS-проба до 3 с +
  // буферизация) устаревшим: его колбэки не должны трогать состояние и звук
  const playTokenRef = useRef<number>(0);
  // токен, за который проигрывание уже посчитано (см. счётчик в play())
  const countedTokenRef = useRef<number>(0);

  const like = useCallback((slug: string) => {
    likeMutate(slug);
  }, [likeMutate]);

  // выбор станции из списка: состояние + адресная строка, без перехода к серверу
  const selectStation = useCallback((nextSlug: string) => {
    // eslint-disable-next-line no-console
    console.log('[selectStation] ->', nextSlug);
    if (nextSlug === activeSlug) return;
    setActiveSlug(nextSlug);
    try {
      // запоминаем последнюю выбранную (воспроизводимую) станцию — она
      // откроется при следующем старте приложения/PWA
      window.localStorage.setItem(LAST_STATION_KEY, nextSlug);
      // history.state сохраняем, чтобы не ломать внутреннее состояние Next-роутера;
      // адрес — настоящий путь страницы станции (совпадает с sitemap и href)
      window.history.replaceState(window.history.state, '', `/station/${nextSlug}`);
    } catch {
      // окружения без localStorage/history API — просто меняем станцию
    }
  }, [activeSlug]);


  // play() возвращает промис: браузер может отклонить его
  // (autoplay policy, сеть и т.д.), поэтому PlayerStateEnum.Playing
  // ставится только после успешного старта.
  // CORS-проба: потоки с Access-Control-Allow-Origin играем через Web Audio
  // (визуализатор), без CORS - напрямую на обычном <audio>: пропуск чужого
  // потока через MediaElementSource глушит звук (см. visualizerEngine.ts)
  const play = useCallback(() => {
    setError(undefined);

    if (!player) {
      setPlayerState(PlayerStateEnum.Paused);
      return;
    }

    setPlayerState(PlayerStateEnum.Play);

    // новый запуск делает все предыдущие устаревшими
    const token = ++playTokenRef.current;
    // остановка предыдущего прослушивания: его минуты в playStats
    stopPlayTimer();

    // счётчик проигрываний: +1 ОДИН раз на успешный запуск (по токену).
    // У no-CORS станций старт проходит через два Playing (play + страховка) —
    // без токена один клик считался бы дважды; пауза -> play и смена
    // станции дают новый токен = новое проигрывание. localStorage('playStats')
    const countPlay = () => {
      if (countedTokenRef.current !== token) {
        countedTokenRef.current = token;
        recordPlay(station.slug);
        // минутный тик lastPlayed/playTimeMin ведёт эффект состояния Playing
      }
    };

    const start = async () => {
      // контекст Web Audio создаём и заводим СИНХРОННО в жесте клика:
      // await ниже выходит из контекста жеста, и отложенный resume
      // может не пройти (autoplay policy)
      const routed = silentRoutedStreams.has(station.stream) ? null : getVisualizerAudio();
      resumeVisualizer();

      // тянем поток сразу, пока идёт CORS-проба - экономит время
      // соединения на первом запуске станции
      if (routed) {
        const abs = new URL(station.stream, window.location.href).href;
        if (routed.src !== abs) routed.src = station.stream;
      }

      const cors = process.env.NEXT_PUBLIC_DISABLE_PLAY
        ? false
        : await probeCorsStream(station.stream);

      // запуск устарел (станцию сменили или нажали паузу, пока шла проба):
      // ничего не трогаем — актуальный запуск сам остановит старый элемент
      if (playTokenRef.current !== token) {
        return;
      }

      const el = (cors ? routed : null) || player;

      // останавливаем другой элемент, если играли через него
      if (currentPlayer && currentPlayer !== el) {
        currentPlayer.pause();
        if (currentPlayer === routed) {
          routed.removeAttribute('src');
          routed.load(); // обрываем лишнюю загрузку, если проба не прошла
        }
      }
      currentPlayer = el;

      // перезапускать поток не нужно, если этот элемент уже его тянет
      const abs = new URL(station.stream, window.location.href).href;
      if (el.src !== abs) el.src = station.stream;

      if (process.env.NEXT_PUBLIC_DISABLE_PLAY) {
        setPlayerState(PlayerStateEnum.Playing);
        countPlay();
        return;
      }

      // AudioContext стартует suspended - возобновляем по жесту пользователя
      resumeVisualizer();

      el.play()
        .then(() => {
          // промис дозрел после смены станции/паузы. Если элемент переиспользован
          // актуальным запуском (тот же player) — не глушим; иначе останавливаем,
          // чтобы старый поток не заиграл внезапно
          if (playTokenRef.current !== token) {
            if (currentPlayer !== el) {
              el.pause();
            }
            return;
          }

          setPlayerState(PlayerStateEnum.Playing);
          countPlay();

          // страховка звука. Два случая:
          //  - контекст suspended (autoplay policy) - звук не пойдёт никогда,
          //    перескакиваем быстро (2 с);
          //  - контекст running, но аналайзер молчит - это нормальная
          //    БУФЕРИЗАЦИЯ потока (соединение + буфер до нескольких секунд),
          //    убивать её нельзя - ждём долго (12 с) и только если тишина
          //    не кончается, считаем граф мёртвым
          if (el !== player) {
            let silentSeconds = 0;
            const watchdog = setInterval(() => {
              // устаревший запуск: элемент уже отдал актуальному
              if (playTokenRef.current !== token || currentPlayer !== el || el.paused) {
                clearInterval(watchdog);
                return;
              }
              const ctxBad = visualizerContextState() !== 'running';
              const silent = ctxBad || isAnalyserSilent();
              silentSeconds = silent ? silentSeconds + 1 : 0;
              const shouldFallback = (ctxBad && silentSeconds >= 2) || silentSeconds >= 12;
              if (shouldFallback) {
                clearInterval(watchdog);
                silentRoutedStreams.add(station.stream);
                if (currentPlayer === el) {
                  el.pause();
                  currentPlayer = player;
                  player.src = station.stream;
                  player.play().catch(() => undefined);
                  // маркер срабатывания страховки (для отладки звука)
                  window.dispatchEvent(new CustomEvent('nr-audio-fallback'));
                }
              }
            }, 1000);
          }
        })
        .catch((err: unknown) => {
          // промис отклонён после смены станции/паузы — не наша забота
          if (playTokenRef.current !== token) {
            return;
          }
          // проба ACAO прошла, но медиа-запрос CORS не прошёл (редкий сервер):
          // страховка — прямой элемент, как делает watchdog при тишине графа
          if (el !== player) {
            el.pause();
            if (el === routed) {
              routed.removeAttribute('src');
              routed.load();
            }
            currentPlayer = player;
            player.src = station.stream;
            player.play().catch(() => undefined);
            setPlayerState(PlayerStateEnum.Playing);
            countPlay();
            window.dispatchEvent(new CustomEvent('nr-audio-fallback'));
            return;
          }
          setPlayerState(PlayerStateEnum.Paused);
          setError(err instanceof Error ? err.message : 'unknown');
        });
    };

    start();
  }, [station]);
  

  const newStationAdd = (data: NewStationInterface) => {
    const uuid = crypto.randomUUID();

    newStationMutate({
      ...data,
      uuid,
      slug: uuid,
      description: '',
      website: '',
      tags: [],
    });
  };

  const onDeleteStationHandler = (slug: string) => {
    deleteStationMutate(slug);
  };

  const pause = () => {
    try {
      // пауза отменяет недозревший запуск: колбэки старой станции не должны
      // заиграть после нажатия паузы
      playTokenRef.current += 1;
      // остановка звука: сбрасываем накопленное playTimeMin
      stopPlayTimer();
      setPlayerState(PlayerStateEnum.Pause);
      if (player) {
        currentPlayer?.pause();
        setPlayerState(PlayerStateEnum.Paused);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    }
  };

  // автозапуск play() при монтировании убран: браузер блокирует воспроизведение
  // до первого взаимодействия пользователя (autoplay policy)
  useEffect(() => {
    setStation(stations.find((station: StationInterface) => station.slug === activeSlug) || stationData);
  }, [activeSlug, stations]);

  // тема: восстановить выбранную (Yaru/Aurora) при старте;
  // custom-тему пикера восстанавливает сам ColorPicker.
  // Заставку снимаем следующим тиком: к этому моменту применены тема, язык
  // и восстановленная станция (эффекты этого же коммита)
  useEffect(() => {
    initTheme();
    const timer = window.setTimeout(hideSplash, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // статистика времени проигрывания: единая точка истины — СОСТОЯНИЕ
  // Playing. Играет: listeningSince пишется в ХРАНИЛИЩЕ (время досчитается
  // даже если таймеры вкладки замерли в фоне) + минутный тик обновляет
  // lastPlayed. Любое другое состояние — flush и снятие флага «играет»
  useEffect(() => {
    if (playerState !== PlayerStateEnum.Playing) {
      stopPlayTimer();
      clearListeningFlag(station.slug);
      return undefined;
    }
    startPlayTimer(station.slug);
    const tick = window.setInterval(() => tickPlayTimer(station.slug), 60000);
    return () => {
      window.clearInterval(tick);
      stopPlayTimer();
    };
  }, [playerState, station.slug]);

  // закрытие страницы/размонтирование: flush накопленного (listeningSince
  // корректно переживёт фон — таймеры не нужны для досчёта)
  useEffect(() => {
    const flush = () => stopPlayTimer();
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      stopPlayTimer();
    };
  }, []);

  // запуск: URL имеет приоритет (глубокая ссылка), затем восстановление последней
  // воспроизводимой станции из localStorage — она же отражается в адресе.
  // Первый визит (пустой localStorage, без ссылки на станцию) — случайная станция
  useEffect(() => {
    // кэш ещё не готов (редкий первый рендер) — восстановим на следующем
    // прогоне (зависимость — длина каталога, не сам массив: его размер
    // меняется [] -> [115] и React ругается на непостоянные deps)
    if (stations.length === 0) return;
    const urlSlug = slugFromUrl();
    if (urlSlug) {
      setActiveSlug(urlSlug);
      // старые поделенные ссылки (?station=<слаг>) нормализуем к
      // каноническому пути — как в ветке lastStation ниже
      try {
        window.history.replaceState(window.history.state, '', `/station/${urlSlug}`);
      } catch {
        // окружения без history API — оставляем как есть
      }
      return;
    }
    try {
      const saved = window.localStorage.getItem(LAST_STATION_KEY);
      if (saved) {
        setActiveSlug(saved);
        window.history.replaceState(window.history.state, '', `/station/${saved}`);
        return;
      }
      // первый визит: случайная станция каталога (SSG всегда рендерит
      // дефолтную — выбор происходит на клиенте после гидрации)
      const random = stations[Math.floor(Math.random() * stations.length)];
      // eslint-disable-next-line no-console
      console.log('[restore] RANDOM ->', random.slug);
      setActiveSlug(random.slug);
      window.history.replaceState(window.history.state, '', `/station/${random.slug}`);
    } catch {
      // нет доступа к localStorage — откроется стартовая станция
    }
  }, [stations.length]);

  // back/forward в браузере — синхронизация со станцией из истории
  // (обе формы адреса: /station/<слаг> и старые ссылки ?station=<слаг>)
  useEffect(() => {
    const onPopState = () => {
      const urlSlug = slugFromUrl();
      if (urlSlug) {
        setActiveSlug(urlSlug);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // каждая появившаяся на экране станция — «последняя воспроизводимая»,
  // НО стартовую (SSR-дефолт, slug-проп) не пишем: это не выбор пользователя,
  // а её запись побеждала случайный выбор первого визита (гонка эффектов)
  useEffect(() => {
    if (station.slug === slug) return;
    try {
      window.localStorage.setItem(LAST_STATION_KEY, station.slug);
    } catch {
      // нет доступа к localStorage
    }
  }, [station, slug]);

  // при смене станции продолжаем играть, если плеер играл ИЛИ грузится:
  // клик по другой станции переключает поток и сбрасывает запуск
  // предыдущей (старый запуск отменяется токеном внутри play()).
  // ЛАЙК играющей станции станции тоже меняет объект station (same slug) —
  // перезапускать поток и инкрементировать playCount в этом случае нельзя:
  // перезапускаем только при реальной смене СЛАГА
  const prevStationSlugRef = useRef<string | null>(null);
  useEffect(() => {
    const slugChanged = prevStationSlugRef.current !== null && prevStationSlugRef.current !== station.slug;
    prevStationSlugRef.current = station.slug;
    if (player && slugChanged && (playerState === PlayerStateEnum.Playing || playerState === PlayerStateEnum.Play)) {
      play();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- реагируем только на смену станции
  }, [station]);

  // заголовок окна/вкладки — за станцией (в standalone-окне PWA виден сразу).
  // Next при hydration переписывает <title> своим RSC-метадата (для офлайн-shell
  // отдающей SSR «дефолтную» станцию), поэтому повторяем через 100 мс
  useEffect(() => {
    const title = `${getDisplayTitle(station)} — ${META_TITLE}`;
    document.title = title;
    const retry = window.setTimeout(() => {
      if (document.title !== title) {
        document.title = title;
      }
    }, 100);
    return () => window.clearTimeout(retry);
  }, [station]);

  // названия треков из ICY-метаданных: второе соединение к потоку
  // (аудио играет своим элементом) — только для потоков с полным
  // CORS-согласием; идёт при ВЫБРАННОЙ станции, независимо от play
  const [trackTitle, setTrackTitle] = useState<string | undefined>(undefined);
  useEffect(() => {
    setTrackTitle(undefined);
    if (!trackTitlesSupported(station)) return undefined;
    const reader = startTrackTitleReader(station, (title: string) => setTrackTitle(title));
    return () => reader.abort();
  }, [station]);

  return (
    <NRadio
      title="FM0"
      stations={stations}
      station={station}
      error={error}
      playerState={playerState}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      trackTitle={trackTitle}
      onPlay={play}
      onPause={pause}
      onLike={like}
      onNewStationAdd={newStationAdd}
      onSelect={selectStation}
      onDeleteStation={onDeleteStationHandler}
    />
  );
};

export default NRadioContainer;
