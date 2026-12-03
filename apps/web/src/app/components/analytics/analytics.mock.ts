import { AnalyticsRoom } from './analytics.models';

export const mockAnalyticsRoom: AnalyticsRoom = {
  id: 3,
  name: 'Screen 3',
  shape: '',
  max_occupancy: 120,
  occupancy: [
    { time: '2026-12-02T18:00:00Z', population: 12 },
    { time: '2026-12-02T18:15:00Z', population: 35 },
    { time: '2026-12-02T18:30:00Z', population: 68 },
    { time: '2026-12-02T18:45:00Z', population: 95 },
    { time: '2026-12-02T19:00:00Z', population: 108 },
    { time: '2026-12-02T19:30:00Z', population: 105 },
    { time: '2026-12-02T20:00:00Z', population: 72 },
    { time: '2026-12-02T20:30:00Z', population: 18 }
  ]
};
