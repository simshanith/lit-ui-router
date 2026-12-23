/// <reference types="vite/client" />

declare module 'virtual:server-state' {
  export const started: boolean;
}

declare module 'virtual:from-rollup-options' {
  export const source: string;
}

declare const __ROWS_DEFINE__: string;
