export interface Room {
    name: string;
    color: string;
    svgpath: string;
    /** Optional demonstration values; not real RFID measurements. */
    capacity?: number;
    occupancy?: number;
    /** A wall-only path, drawn without a colored floor underneath. */
    wallsOnly?: boolean;
}

export type Floors = Record<string, Room[]>;

export interface EventDetails {
    id: number;
    name: string;
    url: string | null;
    date: string | null;
    rooms: Floors;
    permissions: string;
}
