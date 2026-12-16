import { Exit, Schema } from 'effect';
import type { RouterParams } from 'ui-router-effect';
import type { Transition } from 'ui-router-runtime';

export interface Station {
  readonly id: string;
  readonly name: string;
  readonly sector: string;
  readonly status: string;
  readonly summary: string;
}

export const STATIONS: readonly Station[] = [
  {
    id: 'vega',
    name: 'Vega Relay',
    sector: 'Lyra-04',
    status: 'Nominal',
    summary: 'Deep-space optical transponder holding 99.4% lock.',
  },
  {
    id: 'kepler',
    name: 'Kepler Array',
    sector: 'Cygnus-11',
    status: 'Calibration',
    summary: 'Photometry array re-indexing transit baselines.',
  },
  {
    id: 'tycho',
    name: 'Tycho Dome',
    sector: 'Luna-South',
    status: 'Nominal',
    summary: 'Farside radio shelter running quiet-sky integration.',
  },
];

export const ALERTS = [
  {
    id: 'cal-drift',
    stationId: 'kepler',
    severity: 'Notice',
    text: 'Kepler Array baseline drift exceeded 0.4 arcsec; recalibration active.',
  },
  {
    id: 'link-handover',
    stationId: 'vega',
    severity: 'Info',
    text: 'Vega Relay scheduled for downlink handover in 40 minutes.',
  },
] as const;

export const findStation = (id: string): Station | undefined =>
  STATIONS.find((station) => station.id === id);

const StationParamsSchema = Schema.Struct({
  stationId: Schema.String,
});

const decodeStationParams = Schema.decodeUnknownExit(StationParamsSchema);

export const readStationId = (params: RouterParams): string | null =>
  Exit.match(decodeStationParams(params), {
    onFailure: () => null,
    onSuccess: ({ stationId }) => stationId,
  });

const stationByTransition = new WeakMap<Transition, Station>();

export const loadStationForTransition = (
  transition: Transition,
): Promise<void> => {
  const stationId = readStationId(transition.params());

  if (!stationId) {
    return Promise.reject(new Error('Missing stationId parameter'));
  }

  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const station = findStation(stationId);

      if (station) {
        stationByTransition.set(transition, station);
        resolve();
      } else {
        reject(new Error(`Unknown station: ${stationId}`));
      }
    }, 240);
  });
};

export const readLoadedStation = (
  transition: Transition | undefined,
): Station | undefined => {
  if (!transition) return undefined;

  const cached = stationByTransition.get(transition);

  if (cached) return cached;

  const id = readStationId(transition.params());

  return id ? findStation(id) : undefined;
};
