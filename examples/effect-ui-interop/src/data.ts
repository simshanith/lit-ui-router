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
