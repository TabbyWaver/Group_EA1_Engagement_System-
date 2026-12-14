// PostgreSQL BIGINTs arrive as decimal strings; some endpoints return numbers.
// Compare as text so distinct IDs above Number.MAX_SAFE_INTEGER stay distinct.
export type ApiId = string | number;

export function findById<T extends { id: ApiId }>(rows: readonly T[], id: ApiId | null): T | undefined {
    if (id === null) return undefined;
    const key = String(id);
    return rows.find(row => String(row.id) === key);
}

export interface Room {
    name: string;
    svgpath: string;
    capacity: number;
    occupancy: number;
}

export type Floors = Record<string, Room[]>;

export interface EventDetails {
    id: ApiId;
    name: string;
    url: string | null;
    date_and_time: string | null;
    start_time?: string | null;
    end_time?: string | null;
    rooms: Floors;
    permissions: string;
}
