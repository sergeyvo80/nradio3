import React, { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEllipsisVertical, faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';

import ColorPicker from '../ColorPicker/ColorPicker';
import ThemeSwitcher from '../ThemeSwitcher/ThemeSwitcher';
import LangSwitcher from '../LangSwitcher/LangSwitcher';
import Visualizer from '../Visualizer/Visualizer';
import PlayerStateEnum from '@/types/PlayerStateEnum';
import useLang from '@/hooks/useLang';
import { PRODUCT_VERSION, PRODUCT_VERSION_DATE } from '@/constants/version';
import alignNextDevBadge from '@/utils/alignNextDevBadge';
import { cycleStep, getServerStep, getStep, subscribeStep } from '../Visualizer/stepStore';

import styles from './Header.module.scss';

interface Props {
  title: string;
  playerState?: PlayerStateEnum;
  /** поисковый запрос (поднимается в NRadio) + флаг открытой строки */
  searchQuery?: string;
  searchOpen?: boolean;
  onSearchToggle: () => void;
  onSearchChange: (value: string) => void;
  onOpenAbout: () => void;
  onOpenNewStation: () => void;
}

const Header = memo(({ title, playerState, searchQuery = '', searchOpen = false, onSearchToggle, onSearchChange }: Props) => {
  const { t } = useLang();
  // dev-бейджи (React Query Devtools и индикатор Next) — только в dev-сборке;
  // process.env.NODE_ENV инлайнится при сборке, в проде ветка вырезается
  const isDev = process.env.NODE_ENV !== 'production';
  const devToolsRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // авто-фокус строки поиска при открытии
  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);
  // выпадающее меню «⋮»: пикер цвета + версия продукта
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleMenu = useCallback(() => setMenuOpen(prev => !prev), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // индикатор dev-режима Next прибит к углу вьюпорта — подтягиваем его к
  // dev-зоне в шапке (слева от лупы и «⋮», см. utils/alignNextDevBadge)
  useEffect(() => {
    if (!isDev || !devToolsRef.current) return undefined;
    return alignNextDevBadge(devToolsRef.current);
  }, [isDev]);

  // шаг визуализации общий для шапки и копии на странице станции
  // (stepStore): клики по панели циклят его синхронно
  const step = useSyncExternalStore(subscribeStep, getStep, getServerStep);

  // логотип и FMØ — возврат на главную: открытая карточка станции
  // сворачивается (чистит #open и флаг через событие), адрес — «/».
  // Без клиентской навигации: remount контейнера на главной запускал бы
  // восстановление lastStation и уводил адрес на /station/<случайная>
  const goHome = useCallback(() => {
    window.dispatchEvent(new CustomEvent('nr-station-collapse'));
    if (window.location.pathname !== '/') {
      try {
        window.history.replaceState(window.history.state, '', '/');
        document.title = `FM0 — online radio`;
      } catch {
        // окружения без history API — остаёмся на месте
      }
    }
  }, []);

  // бренд «FMØ»: ноль показан глифом Ø (зачёркнутая O из самого шрифта,
  // как в макете) — CSS-линия не нужна. Только в шапке: document.title
  // и метаданные остаются «FM0»
  const renderTitle = (text: string): React.ReactNode => (
    text.endsWith('0')
      ? <>{text.slice(0, -1)}<span className={styles.zero}>Ø</span></>
      : text
  );

  return (
    <header className={styles.Header}>
      <div className={styles.logo}>
        {/* клик по логотипу — возврат на главную (карточка сворачивается) */}
        <button
          type="button"
          className={`iconButton ${styles.logoButton}`}
          onClick={goHome}
          aria-label={t('home')}
        >
          <div className={styles.logoIcon} aria-hidden="true">
            <span className={styles.logoBar} />
            <span className={styles.logoBar} />
            <span className={styles.logoBar} />
          </div>
        </button>
        {/* клик по FMØ — тоже возврат на главную */}
        {/* кнопка внутри h1 сохраняет роль heading и даёт честную
            кнопочную семантику */}
        <h1 className={styles.title}>
          <button type="button" className={styles.titleButton} onClick={goHome} aria-label={t('home')}>
            {renderTitle(title)}
          </button>
        </h1>
        {/* визуализатор в шапке: сразу после надписи FMØ */}
        <Visualizer playerState={playerState} step={step} onCycle={cycleStep} />
      </div>
      <div className={styles.menu}>
        {/* подложка на весь экран: клик вне меню закрывает его */}
        {menuOpen && <div className={styles.menuCover} onClick={closeMenu} aria-hidden="true" />}
        {/* dev-бейджи (только в dev) ЛЕВЕЕ лупы и «⋮»: кнопка React Query
            Devtools, рядом — индикатор Next (выравнивает alignNextDevBadge) */}
        {isDev && (
          <div className={styles.devTools} ref={devToolsRef}>
            <ReactQueryDevtools buttonPosition="relative" initialIsOpen={false} />
          </div>
        )}
        {/* поиск: иконка ЛЕВЕЕ «⋮»; строка ввода — в выпадающем окне
            (position absolute, не расширяет вьюпорт) */}
        <div className={[styles.search, searchOpen ? styles['--open'] : ''].join(' ')}>
          <button
            type="button"
            className={`iconButton ${styles.searchButton} ${searchQuery ? styles['--active'] : ''}`}
            onClick={() => onSearchToggle()}
            aria-label={t('search')}
            aria-expanded={searchOpen}
          >
            <FontAwesomeIcon icon={faMagnifyingGlass} aria-hidden="true" />
          </button>
          {searchOpen && (
            <div className={styles.searchDropdown}>
              <input
                ref={searchInputRef}
                type="text"
                className={styles.searchInput}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') onSearchChange(''); }}
                placeholder={t('searchPlaceholder')}
                aria-label={t('search')}
              />
            </div>
          )}
        </div>
        <button
          type="button"
          className={`iconButton ${styles.menuButton}`}
          onClick={toggleMenu}
          aria-label={t('menu')}
          aria-haspopup="true"
          aria-expanded={menuOpen}
        >
          <FontAwesomeIcon icon={faEllipsisVertical} aria-hidden="true" />
        </button>
        {menuOpen && (
          <div className={styles.menuDropdown}>
            <div className={styles.menuItem}><LangSwitcher /></div>
            <div className={styles.menuItem}><ThemeSwitcher /></div>
            <div className={styles.menuItem}><ColorPicker /></div>
            {/* версия прижата к нижней части выпадашки */}
            <div className={styles.menuItem}>
              <span className={styles.version}>{PRODUCT_VERSION}<span className={styles.versionDate}> — {PRODUCT_VERSION_DATE}</span></span>
            </div>
          </div>
        )}
      </div>
      {/* кнопки info и add скрыты по запросу — вернуть при необходимости:
      <FontAwesomeIcon
        icon={faInfoCircle}
        className={styles.info}
        onClick={onOpenAbout}
      />
      <FontAwesomeIcon
        icon={faAdd}
        className={`${styles.newStation} newStationButton`}
        onClick={onOpenNewStation}
      />
      */}
    </header>
  );
});

Header.displayName = 'Header';

export default Header;
