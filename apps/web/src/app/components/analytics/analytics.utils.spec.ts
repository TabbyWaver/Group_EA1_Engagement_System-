import type { AnalyticsRoom } from './analytics.models';
import { getOccupancyHistory, getRoomSummary } from './analytics.utils';

const room: AnalyticsRoom = {
  id: 108,
  name: 'Studio',
  shape: '',
  max_occupancy: 40,
  occupancy: [],
};
const earlier = '2026-11-27T10:00:00Z';
const later = '2026-11-27T10:30:00Z';

describe('getOccupancyHistory', () => {
  it('orders readings by time, converts numeric strings and excludes invalid readings', () => {
    const history = getOccupancyHistory({
      ...room,
      occupancy: [
        { time: later, population: '12' },
        { time: 'invalid', population: 3 },
        { time: earlier, population: -1 },
        { time: earlier, population: 'unknown' },
        { time: earlier, population: 0 },
      ],
    });

    expect(history).toEqual([
      { timestamp: Date.parse(earlier), population: 0 },
      { timestamp: Date.parse(later), population: 12 },
    ]);
  });

  it('resolves conflicting duplicate timestamps deterministically regardless of input order', () => {
    const firstOrder = getOccupancyHistory({
      ...room,
      occupancy: [
        { time: earlier, population: 10 },
        { time: earlier, population: 25 },
      ],
    });
    const reverseOrder = getOccupancyHistory({
      ...room,
      occupancy: [
        { time: earlier, population: 25 },
        { time: earlier, population: 10 },
      ],
    });

    expect(firstOrder).toEqual([{ timestamp: Date.parse(earlier), population: 25 }]);
    expect(reverseOrder).toEqual(firstOrder);
  });
});

describe('getRoomSummary', () => {
  it('uses the latest reading, not the peak or the last array entry, for utilization', () => {
    const summary = getRoomSummary({
      ...room,
      occupancy: [
        { time: later, population: '12' },
        { time: earlier, population: 32 },
      ],
    });

    expect(summary).toEqual({
      roomId: 108, roomName: 'Studio', capacity: 40, currentOccupancy: 12, utilization: 30,
    });
  });

  it('distinguishes missing readings from a measured zero', () => {
    expect(getRoomSummary(room)).toMatchObject({ currentOccupancy: null, utilization: null });
    expect(getRoomSummary({ ...room, occupancy: [{ time: later, population: 0 }] }))
      .toMatchObject({ currentOccupancy: 0, utilization: 0 });
  });

  it('keeps the headcount but omits utilization when capacity is zero', () => {
    const summary = getRoomSummary({
      ...room,
      max_occupancy: 0,
      occupancy: [{ time: later, population: 12 }],
    });

    expect(summary).toMatchObject({ currentOccupancy: 12, utilization: null });
  });
});
