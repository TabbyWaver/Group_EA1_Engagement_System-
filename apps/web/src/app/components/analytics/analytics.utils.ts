import {
  AnalyticsRoom,
  RoomOccupancyPoint,
  RoomOccupancySummary
} from './analytics.models';

export function getOccupancyHistory(
  room: AnalyticsRoom
): RoomOccupancyPoint[] {
  return (room.occupancy ?? [])
    .map(reading => ({
      timestamp: new Date(reading.time).getTime(),
      population: Number(reading.population)
    }))
    .filter(point =>
      Number.isFinite(point.timestamp) &&
      Number.isFinite(point.population) &&
      point.population >= 0
    )
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function getRoomSummary(
  room: AnalyticsRoom
): RoomOccupancySummary {
  const history = getOccupancyHistory(room);
  const latest = history.at(-1);

  const capacity = Number(room.max_occupancy);
  const validCapacity =
    Number.isFinite(capacity) && capacity > 0 ? capacity : 0;

  const currentOccupancy = latest?.population ?? null;

  const utilization =
    currentOccupancy !== null && validCapacity > 0
      ? (currentOccupancy / validCapacity) * 100
      : null;

  return {
    roomId: room.id,
    roomName: room.name,
    capacity: validCapacity,
    currentOccupancy,
    utilization
  };
}
