import { Context, Effect, Layer, Schema } from 'effect';

export const Star = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  spectralClass: Schema.String,
  constellation: Schema.String,
  distance: Schema.String,
  apparentMagnitude: Schema.String,
  funFact: Schema.String,
});

export type Star = typeof Star.Type;

const stars: readonly Star[] = [
  {
    id: 'sun',
    name: 'Sun',
    spectralClass: 'G2V',
    constellation: '(our star)',
    distance: '8.3 light-minutes',
    apparentMagnitude: '-26.74',
    funFact: "Contains 99.86% of the solar system's mass.",
  },
  {
    id: 'proxima-centauri',
    name: 'Proxima Centauri',
    spectralClass: 'M5.5Ve',
    constellation: 'Centaurus',
    distance: '4.25 ly',
    apparentMagnitude: '11.13',
    funFact: 'Closest star to the Sun; hosts the exoplanet Proxima b.',
  },
  {
    id: 'alpha-centauri-a',
    name: 'Alpha Centauri A',
    spectralClass: 'G2V',
    constellation: 'Centaurus',
    distance: '4.37 ly',
    apparentMagnitude: '0.01',
    funFact: 'A near-twin of the Sun in the nearest star system.',
  },
  {
    id: 'sirius',
    name: 'Sirius',
    spectralClass: 'A1V',
    constellation: 'Canis Major',
    distance: '8.6 ly',
    apparentMagnitude: '-1.46',
    funFact:
      'Brightest star in the night sky, with a white dwarf companion, Sirius B.',
  },
  {
    id: 'vega',
    name: 'Vega',
    spectralClass: 'A0V',
    constellation: 'Lyra',
    distance: '25 ly',
    apparentMagnitude: '0.03',
    funFact:
      'First star ever photographed (1850) and the historic zero point of the magnitude scale.',
  },
  {
    id: 'arcturus',
    name: 'Arcturus',
    spectralClass: 'K1.5III',
    constellation: 'Boötes',
    distance: '36.7 ly',
    apparentMagnitude: '-0.05',
    funFact: "Its light was used to open the 1933 Chicago World's Fair.",
  },
  {
    id: 'polaris',
    name: 'Polaris',
    spectralClass: 'F7Ib',
    constellation: 'Ursa Minor',
    distance: '~433 ly',
    apparentMagnitude: '1.98',
    funFact: 'The current North Star, and a pulsating Cepheid variable.',
  },
  {
    id: 'betelgeuse',
    name: 'Betelgeuse',
    spectralClass: 'M1-2Ia-Iab',
    constellation: 'Orion',
    distance: '~548 ly',
    apparentMagnitude: '0.5 (variable)',
    funFact:
      "A red supergiant so large it would engulf Jupiter's orbit; famously dimmed in 2019-20.",
  },
  {
    id: 'rigel',
    name: 'Rigel',
    spectralClass: 'B8Ia',
    constellation: 'Orion',
    distance: '~860 ly',
    apparentMagnitude: '0.13',
    funFact: 'A blue supergiant roughly 120,000 times as luminous as the Sun.',
  },
  {
    id: 'antares',
    name: 'Antares',
    spectralClass: 'M1.5Iab-Ib',
    constellation: 'Scorpius',
    distance: '~550 ly',
    apparentMagnitude: '1.06 (variable)',
    funFact: 'Its name means "rival of Mars" for its similar reddish hue.',
  },
];

// Approximate real star colors by spectral class letter (O hottest, M coolest)
const spectralColors = new Map([
  ['O', '#92b5ff'],
  ['B', '#a5c0ff'],
  ['A', '#cad8ff'],
  ['F', '#f8f7ff'],
  ['G', '#ffefc4'],
  ['K', '#ffd2a1'],
  ['M', '#ffab6e'],
]);

export const spectralColor = (spectralClass: string): string =>
  spectralColors.get(spectralClass[0]) ?? '#ffffff';

/** The app's data service: it lives as long as the app, where a resolve lives as long as its state. */
export class StarsApi extends Context.Service<
  StarsApi,
  { readonly fetchAll: Effect.Effect<readonly Star[]> }
>()('hellogalaxy/StarsApi') {
  /** In-memory, with a simulated round trip. */
  static readonly layer = Layer.succeed(StarsApi, {
    fetchAll: Effect.succeed(stars).pipe(Effect.delay('200 millis')),
  });
}
