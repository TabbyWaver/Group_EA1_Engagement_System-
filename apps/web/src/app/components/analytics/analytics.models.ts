import type { ApiId } from '../../models/events';

export interface OccupancyReading {
  time: string;
  population: number | string;
}

export interface AnalyticsRoom {
  id: ApiId;
  name: string;
  shape: string;
  max_occupancy: number | string;
  occupancy: OccupancyReading[];
}

export interface AnalyticsFloor {
  id: ApiId;
  name: string;
  event_id: ApiId;
}

export interface RoomOccupancyPoint {
  timestamp: number;
  population: number;
}

export interface RoomOccupancySummary {
  roomId: ApiId;
  roomName: string;
  capacity: number;
  currentOccupancy: number | null;
  utilization: number | null;
}
