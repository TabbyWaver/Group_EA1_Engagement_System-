export interface Room {
    name: string;
    svgpath: string;
    capacity: number;
    occupancy: number;
}

export type Floors = Record<string, Room[]>;

export interface EventDetails {
    id: number;
    name: string;
    url: string | null;
    date_and_time: string | null;
    rooms: Floors;
    permissions: string;
}
