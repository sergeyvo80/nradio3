import '@testing-library/jest-dom';

// jsdom не предоставляет TextDecoder — нужен ICY-парсеру метаданных
import { TextDecoder } from 'node:util';
(globalThis as Record<string, unknown>).TextDecoder = TextDecoder;
