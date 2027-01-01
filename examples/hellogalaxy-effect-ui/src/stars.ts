import { Context, Effect, Layer, Schema } from 'effect';

export const Star = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  spectralClass: Schema.String,
  constellation: Schema.String,
  distance: Schema.String,
});

export type Star = typeof Star.Type;

const stars: readonly Star[] = [
  {
    id: 'sun',
    name: 'Sun',
    spectralClass: 'G2V',
    constellation: '(our star)',
    distance: '8.3 light-minutes',
  },
  {
    id: 'proxima-centauri',
    name: 'Proxima Centauri',
    spectralClass: 'M5.5Ve',
    constellation: 'Centaurus',
    distance: '4.25 ly',
  },
  {
    id: 'sirius',
    name: 'Sirius',
    spectralClass: 'A1V',
    constellation: 'Canis Major',
    distance: '8.6 ly',
  },
  {
    id: 'vega',
    name: 'Vega',
    spectralClass: 'A0V',
    constellation: 'Lyra',
    distance: '25 ly',
  },
  {
    id: 'arcturus',
    name: 'Arcturus',
    spectralClass: 'K1.5III',
    constellation: 'Boötes',
    distance: '36.7 ly',
  },
  {
    id: 'polaris',
    name: 'Polaris',
    spectralClass: 'F7Ib',
    constellation: 'Ursa Minor',
    distance: '~433 ly',
  },
  {
    id: 'betelgeuse',
    name: 'Betelgeuse',
    spectralClass: 'M1-2Ia-Iab',
    constellation: 'Orion',
    distance: '~548 ly',
  },
  {
    id: 'rigel',
    name: 'Rigel',
    spectralClass: 'B8Ia',
    constellation: 'Orion',
    distance: '~860 ly',
  },
];

const facts = new Map([
  ['sun', "Contains 99.86% of the solar system's mass."],
  [
    'proxima-centauri',
    'Closest star to the Sun; hosts the exoplanet Proxima b.',
  ],
  [
    'sirius',
    'Brightest star in the night sky, with a white dwarf companion, Sirius B.',
  ],
  [
    'vega',
    'First star ever photographed (1850) and the historic zero point of the magnitude scale.',
  ],
  ['arcturus', "Its light was used to open the 1933 Chicago World's Fair."],
  ['polaris', 'The current North Star, and a pulsating Cepheid variable.'],
  [
    'betelgeuse',
    "A red supergiant so large it would engulf Jupiter's orbit; famously dimmed in 2019-20.",
  ],
  ['rigel', 'A blue supergiant roughly 120,000 times as luminous as the Sun.'],
]);

/** The app's data service: it lives as long as the app, where a resolve lives as long as its state. */
export class StarsApi extends Context.Service<
  StarsApi,
  {
    readonly list: Effect.Effect<readonly Star[]>;
    readonly fact: (id: string) => Effect.Effect<string>;
  }
>()('StarsApi') {
  /** In-memory, with a simulated round trip so the pending indicator has something to show. */
  static readonly layer = Layer.succeed(StarsApi, {
    list: Effect.succeed(stars).pipe(Effect.delay('200 millis')),
    fact: (id) =>
      Effect.succeed(facts.get(id) ?? '').pipe(Effect.delay('400 millis')),
  });
}
