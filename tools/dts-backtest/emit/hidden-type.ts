interface Hidden {
  readonly id: number;
}

export const hidden = (): Hidden => ({ id: 1 });
