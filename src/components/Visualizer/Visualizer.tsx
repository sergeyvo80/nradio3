'use client';

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faExpand, faXmark } from '@fortawesome/free-solid-svg-icons';

import PlayerStateEnum from '@/types/PlayerStateEnum';
import useLang from '@/hooks/useLang';
import { getAnalyser } from '@/api/visualizerEngine';
import {
  createAurora,
  createOrbs,
  createPulse,
  createRidges,
  createTree,
  createTreeWave,
  createDna,
  createInsects,
  createOcean,
  createSpace,
  createVU,
  type ModeRenderer,
  type Spectrum,
  type Step,
} from './modes';

import type { GLHandle, GLSpectrum } from './webgl/glScenes';

import styles from './Visualizer.module.scss';

interface Props {
  playerState?: PlayerStateEnum;
  /** текущий шаг визуализации — общий для всех инстансов (stepStore) */
  step: Step;
  /** клик в фуллскрине: следующий шаг цикла */
  onCycle: () => void;
  /** размер инстанса: 'header' — компактная панель шапки,
      'station' — широкая копия под счётчиками страницы станции */
  variant?: 'header' | 'station';
}

const Visualizer = memo(({ playerState, step, onCycle, variant = 'header' }: Props): React.ReactNode => {
  const { t } = useLang();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const glHandleRef = useRef<{ render: (mode: string, t: number, sp: GLSpectrum) => void; resize: (w: number, h: number) => void; dispose: () => void } | null>(null);
  const glLoadingRef = useRef(false);
  const glVisibleRef = useRef(false);
  const [full, setFull] = useState(false);      // нативный фуллскрин или оверлей
  const [overlay, setOverlay] = useState(false); // фолбэк, когда Fullscreen API недоступен (iOS Safari)

  // клик по панели: циклическая смена режима (как по клику на FMØ);
  // фуллскрин открывается отдельной кнопкой «развернуть»
  const openFull = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;

    const req = el.requestFullscreen?.();
    if (req && typeof req.then === 'function') {
      req.then(() => undefined).catch(() => setOverlay(true));
    } else if (!('requestFullscreen' in el)) {
      // Fullscreen API недоступен (iOS Safari) - CSS-оверлей на весь вьюпорт
      setOverlay(true);
    }
  }, []);

  const onWrapClick = useCallback(() => {
    onCycle();
  }, []);

  const exitFull = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
    setOverlay(false);
  }, []);

  // синхронизация состояния нативного фуллскрина (в т.ч. выход по Esc)
  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement !== wrapRef.current) {
        setFull(false);
        setOverlay(false);
        // после выхода из фуллскрина панель остаётся на том режиме,
        // что был на фуллскрине (сброс на волну убран по просьбе)
      } else {
        setFull(true);
      }
    };

    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Esc в оверлей-режиме (фолбэк без нативного фуллскрина)
  useEffect(() => {
    if ((!full && !overlay) || document.fullscreenElement) return undefined;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exitFull();
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, overlay, exitFull]);

  // цикл отрисовки
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let raf = 0;
    let t = 0;
    let deadFrames = 0;   // сколько кадров подряд спектр пуст (CORS-поток)
    let pseudo = false;   // псевдо-VU режим

    // рендереры новых режимов: фабрики со своим состоянием
    const aurora = createAurora();
    const ridges = createRidges();
    const pulse = createPulse();
    const orbs = createOrbs();
    const vu = createVU();
    const tree = createTree();
    const treeWave = createTreeWave();
    const dna = createDna();
    const ocean = createOcean();
    const space = createSpace();
    const insects = createInsects();

    // состояние полос: высоты и «пики» (падают медленно, как в Winamp)
    let vals: number[] = [];
    let peaks: number[] = [];

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      // WebGL-канвас: тот же размер, но pixelRatio ограничен 1.5
      const gl = glCanvasRef.current;
      if (gl && glVisibleRef.current) {
        const gdpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const gw = Math.max(1, Math.round(rect.width * gdpr));
        const gh = Math.max(1, Math.round(rect.height * gdpr));
        if (gl.width !== gw || gl.height !== gh) {
          gl.width = gw;
          gl.height = gh;
        }
        glHandleRef.current?.resize(gw, gh);
      }
    };

    // отрисовка GL-мод: спектр собирается здесь же — тот же лог-обход и
    // псевдо-VU, что в 2D-ветке (самодостаточно: аналайзер читается тут)
    const glSpectrum = (analyserNode: AnalyserNode | null): GLSpectrum => {
      const data = new Uint8Array(analyserNode ? analyserNode.frequencyBinCount : 1024);
      if (analyserNode) analyserNode.getByteFrequencyData(data);
      const live = data.some((v) => v > 0);
      const usableBins = Math.floor(data.length * 0.68);
      const bands: number[] = [];
      for (let k = 0; k < 24; k += 1) {
        if (live && analyserNode) {
          const idx = Math.min(data.length - 2, Math.floor(Math.pow(k / 24, 1.6) * usableBins));
          bands.push(Math.max(data[idx], data[idx + 1]) / 255);
        } else {
          const weight = 1 - (k / 24) * 0.55;
          bands.push(Math.max(0.06, weight * (0.18 + 0.72 * Math.abs(Math.sin(t * 0.017 + k * 0.7)) * Math.abs(Math.sin(t * 0.003 + k * 0.23)))));
        }
      }
      const energy = (third: 0 | 1 | 2) => {
        const per = Math.max(1, Math.floor(usableBins / 3));
        const from = third * per;
        const to = Math.min(usableBins, from + per);
        let sum = 0;
        for (let k = from; k < to; k += 1) sum += bands.length === 24 ? (bands[k] ?? 0) * 255 : 0;
        return sum / (to - from) / 255;
      };
      return { bands, bass: energy(0), mid: energy(1), treble: energy(2) };
    };

    const themeColors = () => {
      const cs = getComputedStyle(document.documentElement);
      return {
        accent: cs.getPropertyValue('--current-color').trim() || '#E95420',
        cap: cs.getPropertyValue('--item-color').trim() || '#fff',
        bg: cs.getPropertyValue('--bg-color').trim() || '#1B1922',
      };
    };

    // радуга по полосе: бас — красный, верх — маджента (для цветных версий)
    const bandColor = (i: number, bands: number) =>
      `hsl(${Math.round((i / bands) * 300)} 85% 60%)`;

    // плавная синусоида: пока реального сигнала нет (пауза, лоадер,
    // поток без аналайзера или данные молчат) — спокойная бегущая волна
    const drawSine = (w: number, h: number) => {
      const { accent } = themeColors();

      ctx2d.lineWidth = 2 * dpr;
      ctx2d.strokeStyle = accent;
      ctx2d.beginPath();

      const mid = h / 2;
      // размах волны = высота логотипа (полоска 14px) -> амплитуда ±7px
      const amp = 7 * dpr;

      for (let x = 0; x <= w; x += 2 * dpr) {
        const p = x / w;
        const y = mid + Math.sin(p * 11 + t * 0.055) * amp;
        if (x === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }

      ctx2d.stroke();
    };

    const GL_MODES = new Set(['space', 'ocean']);

    const draw = () => {
      syncSize();
      const { width: w, height: h } = canvas;
      const { accent, cap, bg } = themeColors();
      const { mode, colorful } = step;
      const analyserNode = getAnalyser();

      // WebGL-моды: рисуются на отдельном канвасе (three.js), 2D скрыт
      if (GL_MODES.has(mode)) {
        if (glHandleRef.current) {
          if (!glVisibleRef.current) {
            glVisibleRef.current = true;
            if (glCanvasRef.current) glCanvasRef.current.style.opacity = '1';
            if (canvasRef.current) canvasRef.current.style.opacity = '0';
          }
          glHandleRef.current.render(mode, t, glSpectrum(analyserNode));
          t += 16;
          raf = requestAnimationFrame(draw);
          return;
        }
        if (!glLoadingRef.current) {
          glLoadingRef.current = true;
          import('./webgl/glScenes')
            .then((mod) => mod.createGL(glCanvasRef.current as HTMLCanvasElement))
            .then((handle) => {
              glHandleRef.current = handle;
            })
            .catch(() => {
              // WebGL недоступен — остаёмся на 2D-версии
              glLoadingRef.current = false;
            });
        }
        // пока GL не готов — рисуем 2D-версию (фолбэк)
      }

      if (glVisibleRef.current && !GL_MODES.has(mode)) {
        glVisibleRef.current = false;
        if (glCanvasRef.current) glCanvasRef.current.style.opacity = '0';
        if (canvasRef.current) canvasRef.current.style.opacity = '1';
      }

      ctx2d.clearRect(0, 0, w, h);

      // пауза/лоадер: режимы продолжают рисовать на псевдо-VU
      // (живая анимация без потока); фирменная синусоида осталась
      // только у самого режима wave, когда данные молчат

      // режимы из общего Spectrum: спектр читается один раз за кадр,
      // лог-обход + псевдо-VU определены здесь
      if (mode === 'aurora' || mode === 'ridges' || mode === 'pulse' || mode === 'orbs' || mode === 'vu' || mode === 'tree' || mode === 'treewave' || mode === 'dna' || mode === 'ocean' || mode === 'space' || mode === 'insects') {
        const renderer: ModeRenderer =
          mode === 'aurora' ? aurora
            : mode === 'ridges' ? ridges
              : mode === 'pulse' ? pulse
                : mode === 'orbs' ? orbs
                  : mode === 'vu' ? vu
                    : mode === 'treewave' ? treeWave
                      : mode === 'dna' ? dna
                        : mode === 'ocean' ? ocean
                          : mode === 'space' ? space
                            : mode === 'insects' ? insects
                              : tree;

        const data = new Uint8Array(analyserNode ? analyserNode.frequencyBinCount : 1024);
        if (analyserNode) analyserNode.getByteFrequencyData(data);
        const live = !!analyserNode && data.some((v) => v > 0);

        if (!live) {
          deadFrames += 1;
          if (deadFrames > 20) pseudo = true;
        } else {
          deadFrames = 0;
          pseudo = false;
        }

        const pseudoBand = (i: number, bands: number) => {
          const weight = 1 - (i / bands) * 0.55;
          return Math.max(0.06, weight * (0.18 + 0.72 * Math.abs(Math.sin(t * 0.017 + i * 0.7))
            * Math.abs(Math.sin(t * 0.003 + i * 0.23))));
        };

        const read = (i: number, bands: number) => {
          if (pseudo || !analyserNode) return pseudoBand(i, bands);
          // логарифмический обход: низы шире, верхняя граница 0.68
          const usable = Math.floor(data.length * 0.68);
          const idx = Math.min(data.length - 2, Math.floor(Math.pow(i / bands, 1.6) * usable));
          return Math.max(data[idx], data[idx + 1]) / 255;
        };

        // энергия трети ЧАСТОТНОГО диапазона (0 — басы, 2 — верха):
        // усреднение по сырому диапазону бинов, а не по 3 «полосам» —
        // иначе все три слоя aurora читали бы одни и те же низшие бины
        const usableBins = Math.floor((analyserNode ? analyserNode.frequencyBinCount : 1024) * 0.68);
        const energy = (third: 0 | 1 | 2) => {
          if (pseudo || !analyserNode) return pseudoBand(third, 3);
          const per = Math.max(1, Math.floor(usableBins / 3));
          const from = third * per;
          const to = Math.min(usableBins, from + per);
          let sum = 0;
          for (let k = from; k < to; k += 1) sum += data[k];
          return sum / (to - from) / 255;
        };

        const spectrum: Spectrum = {
          read,
          energy,
          accent,
          cap,
          bg,
          colorful,
          bandColor,
        };

        renderer(ctx2d, w, h, dpr, t, spectrum);
      } else if (mode === 'bars') {
        // две последние полоски убраны: mp3 128 kbps режет верха ~с 16 кГц,
        // они почти всегда пустые и визуализация выглядела обрезанной справа
        const bands = Math.max(14, Math.min(48, Math.floor(w / (7 * dpr))) - 2);
        if (vals.length !== bands) {
          vals = new Array(bands).fill(0);
          peaks = new Array(bands).fill(0);
        }

        const cell = w / bands;
        const barW = Math.max(2 * dpr, cell * 0.62);

        let live = false;
        // монохром: градиент акцент -> светлый; цветная версия — радуга по полосам
        const grad = ctx2d.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, accent);
        grad.addColorStop(1, cap);

        // спектр читаем один раз за кадр
        const data = new Uint8Array(analyserNode ? analyserNode.frequencyBinCount : 1024);
        if (analyserNode) analyserNode.getByteFrequencyData(data);

        for (let i = 0; i < bands; i += 1) {
          let v = 0;

          if (analyserNode && !pseudo) {
            // логарифмический обход спектра: низы шире, верха сжаты;
            // верхняя граница 0.68 — выше у mp3 почти нет энергии
            const usable = Math.floor(data.length * 0.68);
            const idx = Math.min(data.length - 2, Math.floor(Math.pow(i / bands, 1.6) * usable));
            v = Math.max(data[idx], data[idx + 1]) / 255;

            if (v > 0) live = true;
          }

          // CORS-поток без данных: 20 пустых кадров -> псевдо-VU
          if (!live) {
            deadFrames += 1;
            if (deadFrames > 20) pseudo = true;
          } else {
            deadFrames = 0;
            pseudo = false;
          }

          if (pseudo) {
            // плавная имитация: басы активнее
            const weight = 1 - (i / bands) * 0.55;
            v = weight * (0.18 + 0.72 * Math.abs(Math.sin(t * 0.017 + i * 0.7))
              * Math.abs(Math.sin(t * 0.003 + i * 0.23)));
            v = Math.max(v, 0.06);
          }

          vals[i] = Math.max(v, vals[i] * 0.86);          // спад столбика
          peaks[i] = Math.max(vals[i], peaks[i] - 0.008); // пик падает медленно

          const bh = Math.max(2 * dpr, vals[i] * h * 0.96);
          const x = i * cell + (cell - barW) / 2;

          ctx2d.fillStyle = colorful ? bandColor(i, bands) : grad;
          ctx2d.fillRect(x, h - bh, barW, bh);

          // белый пик-«шапка»
          if (peaks[i] > 0.02) {
            const ph = Math.max(2 * dpr, peaks[i] * h * 0.96);
            ctx2d.fillStyle = cap;
            ctx2d.globalAlpha = 0.9;
            ctx2d.fillRect(x, h - ph - 2 * dpr, barW, 2 * dpr);
            ctx2d.globalAlpha = 1;
          }
        }
      } else {
        // осциллоскоп
        const data = new Uint8Array(analyserNode ? analyserNode.fftSize : 2048);
        if (analyserNode) analyserNode.getByteTimeDomainData(data);

        const silent = data.every((s) => s === 128 || s === 0);

        if (silent) {
          // реального сигнала ещё нет - плавная синусоида
          drawSine(w, h);
        } else {
          ctx2d.lineWidth = 2 * dpr;
          // цветная версия: линия переливается по ширине через 5 оттенков
          if (colorful) {
            const g = ctx2d.createLinearGradient(0, 0, w, 0);
            for (let k = 0; k <= 4; k += 1) g.addColorStop(k / 4, `hsl(${200 + k * 35} 85% 60%)`);
            ctx2d.strokeStyle = g;
          } else {
            ctx2d.strokeStyle = accent;
          }
          ctx2d.beginPath();

          const mid = h / 2;
          const amp = h * 0.38;

          for (let x = 0; x <= w; x += 2 * dpr) {
            const p = x / w;
            const y = mid + ((data[Math.floor(p * data.length)] - 128) / 128) * amp;

            if (x === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
          }

          ctx2d.stroke();
        }
      }

      t += 1;
      raf = requestAnimationFrame(draw);
    };

    draw();

    return () => cancelAnimationFrame(raf);
  }, [playerState, step, full]);

  return (
    <>
      <div
        ref={wrapRef}
        className={[styles.Visualizer, full ? styles['--full'] : '', overlay ? styles['--overlay'] : '', variant === 'station' ? styles['--station'] : ''].join(' ')}
        onClick={onWrapClick}
        onKeyDown={(e) => {
          // клавиатура: Enter/Space — как клик (смена режима)
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onWrapClick();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={t('visualizer')}
      >
        <canvas ref={canvasRef} className={styles.canvas} />
        <canvas ref={glCanvasRef} className={`${styles.canvas} ${styles.glCanvas}`} style={{ opacity: 0 }} />
        {/* крестик выхода: приглушён (opacity .5), при наведении — ярче */}
        {(full || overlay) && (
          <button
            type="button"
            className={`iconButton ${styles.close}`}
            aria-label={t('close')}
            onClick={(e) => { e.stopPropagation(); exitFull(); }}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </button>
        )}
      </div>
      {/* кнопка «развернуть»: фуллскрин визуализации; скрыта в фуллскрине */}
      {!full && !overlay && (
        <button
          type="button"
          className={`iconButton ${styles.expand}`}
          aria-label={t('expand')}
          onClick={(e) => { e.stopPropagation(); openFull(); }}
        >
          <FontAwesomeIcon icon={faExpand} aria-hidden="true" />
        </button>
      )}
    </>
  );
});

Visualizer.displayName = 'Visualizer';

export default Visualizer;