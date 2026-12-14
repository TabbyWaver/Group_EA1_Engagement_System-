import {
  AnalyticsRoom,
  RoomOccupancyPoint,
  RoomOccupancySummary
} from './analytics.models';

export function getOccupancyHistory(
  room: AnalyticsRoom
): RoomOccupancyPoint[] {
  // Collapse same-timestamp conflicts deterministically (independent of SQL order)
  // by keeping the higher recorded population when no revision identifier exists.
  const byTimestamp = new Map<number, number>();
  for (const reading of room.occupancy ?? []) {
    const timestamp = new Date(reading.time).getTime();
    const population = Number(reading.population);
    if (
      !Number.isFinite(timestamp) ||
      !Number.isFinite(population) ||
      population < 0
    ) {
      continue;
    }
    const existing = byTimestamp.get(timestamp);
    if (existing === undefined || population > existing) {
      byTimestamp.set(timestamp, population);
    }
  }

  return Array.from(byTimestamp.entries())
    .map(([timestamp, population]) => ({ timestamp, population }))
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
