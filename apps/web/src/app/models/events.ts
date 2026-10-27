export interface Door { offset: number; width: number; }

export interface Room {
    name: string;
    type: string;
    origin: { x: number; y: number };
    size: { x: number; y: number };
    color: string;
    doors: Door[][];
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