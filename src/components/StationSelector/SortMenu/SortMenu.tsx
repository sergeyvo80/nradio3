import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';

import styles from './SortMenu.module.scss';

export type SortMode = 'default' | 'tags' | 'last' | 'lastAdded' | 'most' | 'time' | 'alpha';

export interface SortOption {
  id: SortMode;
  label: string;
}

interface Props {
  open: boolean;
  value: SortMode;
  options: SortOption[];
  onSelect: (id: SortMode) => void;
}

// выпадашка сортировки: стиль как у диалога фильтра (панель, бордер,
// радиус, тень, строки с подсветкой), но лёгкий — якорится под иконкой
const SortMenu = ({ open, value, options, onSelect }: Props) => {
  if (!open) return null;

  return (
    <div className={styles.popup}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={[styles.row, value === option.id ? styles['--active'] : ''].join(' ')}
          onClick={() => onSelect(option.id)}
        >
          <span className={styles.label}>{option.label}</span>
          {value === option.id && <FontAwesomeIcon icon={faCheck} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
};

SortMenu.displayName = 'SortMenu';

export default SortMenu;
