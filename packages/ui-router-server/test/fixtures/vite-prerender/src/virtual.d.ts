declare module 'virtual:highlighted-code' {
  export const snippet: string;
  export const isBuild: boolean;
}

declare module 'virtual:build-only' {
  export const marker: string;
}

declare const __PRERENDER_DEFINE__: string;

interface ImportMetaEnv {
  readonly BASE_URL: string;
}
