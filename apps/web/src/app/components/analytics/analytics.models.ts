export interface OccupancyReading {
  time: string;
  population: number | string;
}

export interface AnalyticsRoom {
  id: number;
  name: string;
  shape: string;
  max_occupancy: number;
  occupancy: OccupancyReading[];
}

export interface AnalyticsFloor {
  id: number;
  name: string;
  event_id: number;
}

export interface RoomOccupancyPoint {
  timestamp: number;
  population: number;
}

export interface RoomOccupancySummary {
  roomId: number;
  roomName: string;
  capacity: number;
  currentOccupancy: number | null;
  utilization: number | null;
}
