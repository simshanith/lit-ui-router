declare module 'virtual:highlighted-code' {
  export const snippet: string;
}

declare module 'virtual:cell' {
  export const hook: import('./form-hooks.ts').FormHook;
  export const form: keyof typeof import('./forms.tsx').forms;
}
