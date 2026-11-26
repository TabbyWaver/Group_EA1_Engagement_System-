import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { Router } from '@angular/router';
import { httpResource } from '@angular/common/http';
import { EventDetails } from '../../models/events';
import { Map } from '../../components/map/map';
import { Selector } from '../../components/selector/selector';
import { Floors, Room } from '../../models/events';

/** This is a frontend-only, independently testable floor-plan demo. */
@Component({
    selector: 'app-occupancy-demo',
    imports: [Map, Selector],
    templateUrl: './demo.html',
    styleUrl: './demo.css',
})
export class OccupancyDemo {
    private router = inject(Router);

    name = input.required<string>();// pre decoded

    event = httpResource<EventDetails>(
        () => `/api/events/${encodeURIComponent(this.name())}`
    );

    floors = computed(() => Object.keys(this.event.value()?.rooms ?? {}));
    selectedFloor = linkedSignal<string[], string | null>({
        source: this.floors,
        computation: (floors, prev) =>
            prev?.value && floors.includes(prev.value) ? prev.value : floors[0] ?? null,
    });

    handleFloorSelect = (floor: string) => {
        this.selectedFloor.set(floor);
    };

    back() {
        this.router.navigate(['/home']);
    }

    /*private readonly regions: Array<Pick<Room, 'name' | 'svgpath' | 'capacity' | 'occupancy'>> = [
        { name: 'Room A', svgpath: 'M -364.1 -105.0 L -336.2 -150.1 L -255.0 -168.1 L -255.0 -104.1 L -229.6 -13.9 L -229.6 43.5 L -255.8 164.8 L -327.2 147.6 L -364.1 123.0 Z', capacity: 120, occupancy: 30 },
        { name: 'Room B', svgpath: 'M -134.5 -104.1 L 130.4 -104.1 L 130.4 -28.7 L -134.5 -28.7 Z', capacity: 90, occupancy: 72 },
        { name: 'Room C', svgpath: 'M -216.5 64.8 L 26.2 64.8 L 26.2 164.8 L -216.5 164.8 Z', capacity: 85, occupancy: 15 },
        { name: 'Room D', svgpath: 'M 26.2 64.8 L 161.5 64.8 L 161.5 164.8 L 26.2 164.8 Z', capacity: 50, occupancy: 48 },
        { name: 'Room E', svgpath: 'M 161.5 -104.1 L 360.8 -104.1 L 360.8 122.2 L 327.2 157.4 L 161.5 164.8 Z', capacity: 150, occupancy: 135 },
        { name: 'Entrance/Security', svgpath: 'M -255.0 -168.1 L -158.3 -168.1 L -158.3 -104.1 L -255.0 -104.1 Z', capacity: 40, occupancy: 10 },
        { name: 'Central Hall', svgpath: 'M -229.6 -104.1 L -134.5 -104.1 L -134.5 -28.7 L 161.5 -28.7 L 161.5 65.6 L 26.2 65.6 L -216.5 65.6 L -216.5 164.8 L -255.8 164.8 L -229.6 36.9 L -229.6 -12.3 L -255.0 -104.1 Z', capacity: 300, occupancy: 180 },
    ];

    // A separate SVG wall path is necessary: walls remain connected and gray while
    // each room floor can change color independently. 'M' starts a new wall section.
    private readonly sharedWalls: Room = {
        name: 'Building walls',
        color: '#eeeeee',
        wallsOnly: true,
        svgpath: 'M -255.0 -168.1 L -285.4 -166.5 L -318.2 -155.8 L -345.2 -139.4 L -362.4 -119.7 L -364.1 -102.5 L -364.1 112.3 L -359.2 131.2 L -338.7 146.0 L -305.9 156.6 L -255.8 164.8 L 278.8 164.8 L 316.5 157.4 L 344.4 141.9 L 360.8 119.7 L 360.8 -104.1 L -158.3 -104.1 L -158.3 -168.1 L -198.4 -168.1 M -255.0 -168.1 L -226.3 -168.1 M -255.0 -168.1 L -255.0 -104.1 L -211.6 -104.1 M -158.3 -104.1 L -158.3 -168.1 M -255.0 -104.1 L -241.1 -64.8 L -233.7 -36.9 L -230.4 -12.3 M -230.4 40.2 L -242.7 105.0 L -255.8 164.8 M -134.5 -104.1 L -134.5 -28.7 L -116.4 -28.7 M -73.8 -28.7 L 130.4 -28.7 L 130.4 -104.1 M 130.4 -104.1 L 161.5 -104.1 L 161.5 -23.8 M -216.5 164.8 L -216.5 65.6 L -138.6 65.6 M -95.1 65.6 L 26.2 65.6 L 26.2 164.8 M 26.2 164.8 L 26.2 65.6 L 70.5 65.6 M 106.6 65.6 L 137.8 65.6 L 161.5 80.4 L 161.5 164.8 M 161.5 -104.1 L 161.5 -32.8 M 161.5 20.5 L 161.5 65.6'
    };

    readonly floorNames = ['ground', 'first', 'second'];
    activeFloor = signal('ground');

    floors = signal<Floors>(Object.fromEntries(
        this.floorNames.map((floor, index) => [floor, [
            ...this.regions.map((region, n) => ({
                ...region,
                name: `${region.name}`, // unique within each floor; floor selected separately
                color: '#fa3095',
                occupancy: Math.min(region.capacity!, Math.round(region.occupancy! * [1, 0.6, 1.2][index])),
            } satisfies Room)),
            { ...this.sharedWalls },
        ]])
    ));/**/

    /*currentRooms = computed(() => (this.event.value().rooms[this.activeFloor()] ?? []).filter(room => !room.wallsOnly));

    changeCount(roomName: string, input: string) {
        const count = Math.max(0, Math.round(Number(input) || 0));
        const floorName = this.activeFloor();
        this.floors.update(floors => ({
            ...floors,
            [floorName]: floors[floorName].map(room =>
                room.name === roomName ? { ...room, occupancy: count } : room
            ),
        }));
    }*/
}
