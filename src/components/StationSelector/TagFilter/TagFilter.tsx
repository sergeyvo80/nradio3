import React, { useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMagnifyingGlass, faXmark } from '@fortawesome/free-solid-svg-icons';

import useLang from '@/hooks/useLang';

import styles from './TagFilter.module.scss';

export interface TagOption {
  tag: string;
  count: number;
}

interface Props {
  open: boolean;
  options: TagOption[];
  selected: string[];
  onToggle: (tag: string) => void;
  onClear: () => void;
  /** клик по крестику — закрыть диалог (выбор сохраняется) */
  onClose: () => void;
  /** пункт «w/o favorites»: только в диалоге All stations;
      отмечен по умолчанию, кнопка «Сбросить» его не трогает */
  woFavorites?: boolean;
  onToggleWoFavorites?: () => void;
}

// попап фильтра по тегам: список чекбоксов с мультивыбором,
// сверху — поиск по тегам, сколько выбрано, сброс и крестик закрытия.
// Поиск — локальное состояние; при закрытии диалог сбрасывается
// (компонент остаётся смонтированным — сбрасываем явно)
const TagFilter = ({ open, options, selected, onToggle, onClear, onClose, woFavorites, onToggleWoFavorites }: Props) => {
  const { t } = useLang();
  const [query, setQuery] = useState('');

  React.useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  // поиск: подстрока без учёта регистра по имени тега
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(({ tag }) => tag.toLowerCase().includes(q));
  }, [options, query]);

  if (!open) return null;

  return (
    <div className={styles.popup}>
      <div className={styles.head}>
        <span className={styles.title}>{t('filterTags')}</span>
        {selected.length > 0 && (
          <button type="button" className={styles.clear} onClick={onClear}>
            {t('clear')}
          </button>
        )}
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('close')}>
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
        </button>
      </div>
      <label className={styles.searchRow}>
        <FontAwesomeIcon icon={faMagnifyingGlass} className={styles.searchIcon} aria-hidden="true" />
        <input
          type="text"
          className={styles.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search')}
          aria-label={t('search')}
        />
        {query && (
          <button
            type="button"
            className={styles.searchClear}
            onClick={() => setQuery('')}
            aria-label={t('clear')}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </button>
        )}
      </label>
      {/* пункт «w/o favorites»: СВЕРХУ тегов, отмечен по умолчанию;
          «Сбросить» его не трогает — он вне выбранных тегов.
          Разделитель — только вместе с пунктом (в диалоге favorites
          без него линия не нужна) */}
      {woFavorites !== undefined && (
        <>
          <label className={styles.row}>
            <input
              type="checkbox"
              className={styles.box}
              checked={woFavorites}
              onChange={onToggleWoFavorites}
            />
            <span className={styles.name}>{t('withoutFavorites')}</span>
          </label>
          <div className={styles.tagsDivider} />
        </>
      )}
      <ul className={styles.list}>
        {visible.length === 0 && (
          <li className={styles.empty}>{t('nothingFound')}</li>
        )}
        {visible.map(({ tag, count }) => (
          <li key={tag}>
            <label className={styles.row}>
              <input
                type="checkbox"
                className={styles.box}
                checked={selected.includes(tag)}
                onChange={() => onToggle(tag)}
              />
              <span className={styles.name}>{tag}</span>
              <span className={styles.count}>{count}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
};

TagFilter.displayName = 'TagFilter';

export default TagFilter;
