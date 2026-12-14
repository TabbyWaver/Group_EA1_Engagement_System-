import { Component, DestroyRef, ElementRef, HostListener, NgZone, afterNextRender, inject, viewChild, input, untracked } from '@angular/core';
import { computed, effect, linkedSignal, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import * as THREE from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Selector } from '../selector/selector';
import { ApiId, findById } from '../../models/events';

type Point = { x: number; y: number };

// ---- API models -----------------------------------------------------------
// Adjust Permissions to whatever shape your API actually returns.
type Permissions = string[];

/** GET /api/events/[eventId] (only the fields the map uses) */
export interface EventInfo {
    id?: ApiId;
    start_time: string; // ISO timestamp
    end_time: string;   // ISO timestamp
}

/** GET /api/rooms/[roomId]/activities */
export interface Activity {
    id?: ApiId;
    name: string;
    start_time: string; // ISO timestamp
    end_time: string;   // ISO timestamp
    permissions: Permissions;
}

/** GET /api/floors/[floorId]/rooms */
export interface Room {
    id: ApiId;
    name: string;
    shape: string; // SVG path data (was `svgpath`)
    max_occupancy: number | string;
    permissions: Permissions;
    occupancy: OccupancyReading[];
}

export interface OccupancyReading {
    time: string;               // ISO timestamp, e.g. 2026-11-27T12:00:00.000Z
    population: string | number; // API currently sends a string, e.g. "24"
}

/** GET /api/events/[eventId]/floors */
export interface Floor {
    id: ApiId;
    name: string;
    permissions: Permissions;
}

interface OccupancyPeak {
    population: number;
    timestamp: string;
}

interface FloorPeakSummary {
    id: ApiId;
    name: string;
    peak: OccupancyPeak | null;
}

interface EventPeakSummary {
    venue: {
        peak: OccupancyPeak | null;
        floor_count: number;
        room_count: number;
    };
    floors: FloorPeakSummary[];
}

const GREEN = new THREE.Color('#2ecc40');
const RED = new THREE.Color('#ff2020');

const GREY = new THREE.Color('#9e9e9e'); // no data

// t = 0 → green, t = 1 → red. Writes into `target` to avoid allocating per frame.
function colourAt(t: number, target = new THREE.Color()) {
    return target.copy(GREEN).lerpHSL(RED, t);
}

/** [epochMs, population] pairs, sorted by time ascending */
type Series = [number, number][];

// Parse the API's readings once per room load, so scrubbing never parses dates.
// Collapse same-timestamp conflicts deterministically (independent of SQL order)
// by keeping the higher recorded population when no revision identifier exists.
function toSeries(readings: OccupancyReading[] | null | undefined): Series {
    const byTime = new globalThis.Map<number, number>();
    for (const r of readings ?? []) {
        const t = Date.parse(r.time);
        const p = Number(r.population);
        if (!Number.isNaN(t) && Number.isFinite(p) && p >= 0) {
            const existing = byTime.get(t);
            if (existing === undefined || p > existing) byTime.set(t, p);
        }
    }
    return Array.from(byTime.entries()).sort((a, b) => a[0] - b[0]);
}

// Last population at or before `t` (binary search), or null if there's no earlier reading
function populationAt(series: Series, t: number): number | null {
    let lo = 0, hi = series.length - 1, found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (series[mid][0] <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found === -1 ? null : series[found][1];
}

type RoomMesh = {
    mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>;
    series: Series;
    maxOccupancy: number;
};

// Dispose all owned geometries, materials and textures beneath an Object3D.
function disposeObject3D(root: THREE.Object3D): void {
    root.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const material of materials) {
                if (!material) continue;
                for (const value of Object.values(material)) {
                    if (value instanceof THREE.Texture) {
                        value.dispose();
                    }
                }
                material.dispose();
            }
        } else if (obj instanceof THREE.Sprite) {
            obj.material.map?.dispose();
            obj.material.dispose();
        }
    });
}

// Create a lightweight, non-interactive floating room label sprite above a room floor.
function createRoomLabelSprite(text: string, center: THREE.Vector3): THREE.Sprite | null {
    if (typeof document === 'undefined' || (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))) {
        return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return null;

    ctx.fillStyle = 'rgba(16, 24, 32, 0.82)';
    ctx.beginPath();
    ctx.roundRect?.(4, 8, 248, 48, 12);
    if (!ctx.roundRect) ctx.rect(4, 8, 248, 48);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = text.length > 20 ? `${text.slice(0, 19)}…` : text;
    ctx.fillText(label, 128, 32, 232);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(center.x, 26, center.z);
    sprite.scale.set(90, 22.5, 1);
    sprite.renderOrder = 2;
    sprite.userData['isRoomLabel'] = true;
    // Prevent labels from intercepting room floor hover/click raycasts.
    sprite.raycast = () => {};
    return sprite;
}

// Colour one room for time `t`; grey if there's no time, no reading yet or no capacity
function paintRoom(room: RoomMesh, t: number | null) {
    const target = room.mesh.material.color;
    const pop = t == null ? null : populationAt(room.series, t);
    if (pop == null || !(room.maxOccupancy > 0)) {
        target.copy(GREY);
        return;
    }
    colourAt(Math.min(pop / room.maxOccupancy, 1), target); // over capacity stays red
}

@Component({
    imports: [Selector, DatePipe],
    selector: 'app-map',
    styleUrl: './map.css',
    templateUrl: './map.html',
})
export class Map {
    private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('threeCanvas');
    private mapViewport = viewChild.required<ElementRef<HTMLDivElement>>('mapViewport');
    private mapDialog = viewChild<ElementRef<HTMLDivElement>>('mapDialog');
    private expandButton = viewChild<ElementRef<HTMLButtonElement>>('expandButton');
    private destroyRef = inject(DestroyRef);
    private ngZone = inject(NgZone);
    private previouslyFocused: HTMLElement | null = null;

    event_id = input<ApiId>();

    peakSummary = httpResource<EventPeakSummary>(() => {
        const id = this.event_id();

        return id == null
            ? undefined
            : `/api/events/${encodeURIComponent(id)}/occupancy-peaks`;
    });

    selectedFloorPeak = computed(() => {
        const floor = this.currentFloor();

        if (!floor || !this.peakSummary.hasValue()) {
            return null;
        }

        return findById(this.peakSummary.value().floors, floor.id) ?? null;
    });


    expanded = signal(false);

    toggleExpanded(): void {
        if (this.expanded()) {
            this.closeExpanded();
            return;
        }
        this.previouslyFocused = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        this.expanded.set(true);
        queueMicrotask(() => {
            this.expandButton()?.nativeElement.focus();
        });
    }

    closeExpanded(): void {
        if (!this.expanded()) return;
        this.expanded.set(false);
        const restoreTarget = this.previouslyFocused ?? this.expandButton()?.nativeElement ?? null;
        this.previouslyFocused = null;
        queueMicrotask(() => restoreTarget?.focus());
    }

    @HostListener('document:keydown.escape')
    onEscape(): void { if (this.expanded()) this.closeExpanded(); }

    onDialogKeydown(event: KeyboardEvent): void {
        if (!this.expanded() || event.key !== 'Tab') return;
        const container = this.mapDialog()?.nativeElement;
        if (!container) return;
        const focusables = Array.from(
            container.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
            )
        ).filter(el => el.tabIndex >= 0);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
            if (!active || active === first || !container.contains(active)) {
                event.preventDefault();
                last.focus();
            }
        } else if (active === last || !container.contains(active)) {
            event.preventDefault();
            first.focus();
        }
    }


    // ---- Timeline -------------------------------------------------------------
    event = httpResource<EventInfo>(() => {
        const id = this.event_id();
        return id == null ? undefined : `/api/events/${encodeURIComponent(id)}`;
    });

    private startMs = computed(() => {
        if (!this.event.hasValue()) return null;
        const ms = Date.parse(this.event.value().start_time);
        return Number.isNaN(ms) ? null : ms;
    });

    private endMs = computed(() => {
        if (!this.event.hasValue()) return null;
        const ms = Date.parse(this.event.value().end_time);
        return Number.isNaN(ms) ? null : ms;
    });

    // Slider max: length of the event in whole minutes
    durationMinutes = computed(() => {
        const start = this.startMs();
        const end = this.endMs();
        if (start == null || end == null) return 0;
        return Math.max(0, Math.round((end - start) / 60_000));
    });

    offsetMinutes = linkedSignal({
        source: this.event_id,
        computation: () => 0,
    });


    // The moment the slider points at, in epoch ms (null until the event has loaded)
    private currentMs = computed(() => {
        const start = this.startMs();
        if (start == null) return null;
        const target = start + this.offsetMinutes() * 60_000;
        const end = this.endMs();
        return end == null ? target : Math.min(target, end);
    });

    // Sorted unique sample offsets (minutes from start) within the event window
    // so 1x playback can visit every recorded occupancy state without skipping.
    private sampleOffsets = computed(() => {
        const start = this.startMs();
        const end = this.endMs();
        if (start == null || end == null) return [] as number[];
        const offsets = new Set<number>();
        for (const { series } of this.parsedRooms()) {
            for (const [t] of series) {
                if (t > start && t <= end) {
                    offsets.add((t - start) / 60_000);
                }
            }
        }
        return Array.from(offsets).sort((a, b) => a - b);
    });

    // Same moment as a Date, for the DatePipe in the template
    currentTime = computed(() => {
        const ms = this.currentMs();
        return ms == null ? null : new Date(ms);
    });


    isPlaying = signal(false);

    private playbackTimer: ReturnType<typeof setInterval> | null = null;

    playbackSpeed = signal(1);

    cyclePlaybackSpeed() {
        const speeds = [1, 2, 5, 10];
        const index = speeds.indexOf(this.playbackSpeed());

        this.playbackSpeed.set(speeds[(index + 1) % speeds.length]);
    }


    startPlayback() {
        if (this.isPlaying() || this.durationMinutes() <= 0 || !this.currentTime()) {
            return;
        }

        // Restart when playback has reached the end.
        if (this.offsetMinutes() >= this.durationMinutes()) {
            this.offsetMinutes.set(0);
        }

        this.isPlaying.set(true);

        // Advance through the timeline, stopping at the end.
        this.playbackTimer = setInterval(() => {
            const duration = this.durationMinutes();

            if (duration <= 0) {
                this.pausePlayback();
                return;
            }

            const baseStep = Math.max(1, Math.ceil(duration / 600));
            const speed = this.playbackSpeed();
            const current = this.offsetMinutes();
            let next = current + baseStep * speed;

            if (speed === 1) {
                // Ensure every recorded sample within the event is visited at 1x speed.
                const offsets = this.sampleOffsets();
                const threshold = current + 1e-6;
                let lo = 0, hi = offsets.length;
                while (lo < hi) {
                    const mid = (lo + hi) >>> 1;
                    if (offsets[mid] <= threshold) lo = mid + 1;
                    else hi = mid;
                }
                const nextSample = lo < offsets.length ? offsets[lo] : undefined;
                if (nextSample !== undefined && nextSample < next) {
                    next = nextSample;
                }
            }

            this.offsetMinutes.set(Math.min(next, duration));

            if (next >= duration) {
                this.pausePlayback();
            }
        }, 100);

    }

    pausePlayback() {
        if (this.playbackTimer !== null) {
            clearInterval(this.playbackTimer);
            this.playbackTimer = null;
        }

        this.isPlaying.set(false);
    }

    onScrub(event: Event) {
        this.pausePlayback();

        this.offsetMinutes.set(
            (event.target as HTMLInputElement).valueAsNumber
        );
    }

    // -------------------------------------------------------------------------

    // ---- Data loading: event → floors → rooms → (hovered room) activities ----
    // Returning `undefined` from the request function means "don't fetch yet".

    floors = httpResource<Floor[]>(() => {
        const id = this.event_id();
        return id == null ? undefined : `/api/events/${encodeURIComponent(id)}/floors`;
    });

    // Floors in the order the API returns them
    floorList = computed(() => this.floors.hasValue() ? this.floors.value() : []);

    // Kept so the existing Selector binding in the template still works
    floorNames = computed(() => this.floorList().map(f => f.name));

    private selectedFloorId = linkedSignal<ApiId | undefined, ApiId | null>({
        source: this.event_id,
        computation: () => null,
    });
    currentFloor = computed<Floor | undefined>(() => {
        const floors = this.floorList();
        const selectedId = this.selectedFloorId();
        return selectedId === null ? floors[0] : findById(floors, selectedId);
    });

    rooms = httpResource<Room[]>(() => {
        const floor = this.currentFloor();
        return floor ? `/api/floors/${encodeURIComponent(floor.id)}/rooms` : undefined;
    });

    private hoveredRoomId = linkedSignal<ApiId | undefined, ApiId | null>({
        source: () => this.currentFloor()?.id,
        computation: () => null,
    });
    private selectedRoomId = linkedSignal<ApiId | undefined, ApiId | null>({
        source: () => this.currentFloor()?.id,
        computation: () => null,
    });

    hoveredRoom = computed(() => {
        const selected = this.hoveredRoomId();
        return this.rooms.hasValue()
            ? findById(this.rooms.value(), selected) ?? null
            : null;
    });

    inspectedRoomId = computed(() => this.hoveredRoomId() ?? this.selectedRoomId());

    isRoomSelected(id: ApiId): boolean {
        const selected = this.selectedRoomId();
        return selected !== null && String(selected) === String(id);
    }

    toggleRoomSelection(id: ApiId): void {
        this.selectedRoomId.set(this.isRoomSelected(id) ? null : id);
    }

    clearRoomSelection(): void {
        this.selectedRoomId.set(null);
    }

    // Parse and sort each room's occupancy series once when rooms load,
    // avoiding repeated Date.parse() and sorting during playback ticks.
    private parsedRooms = computed(() => {
        const list = this.rooms.hasValue() ? this.rooms.value() : [];
        return list.map(room => ({
            room,
            series: toSeries(room.occupancy),
            capacity: Number(room.max_occupancy) || 0,
        }));
    });

    // Cache each room's window-scoped peak once per room load / event window.
    private roomPeaks = computed(() => {
        const start = this.startMs();
        const end = this.endMs();
        const hasWindow = start != null && end != null && start < end;
        return this.parsedRooms().map(({ series }) => {
            let best: [number, number] | null = null;
            for (const reading of series) {
                if (hasWindow && (reading[0] < start || reading[0] > end)) continue;
                if (best === null || reading[1] > best[1]) best = reading;
            }
            return best;
        });
    });

    roomStats = computed(() => {
        const now = this.currentMs();
        const parsed = this.parsedRooms();
        const peaks = this.roomPeaks();
        return parsed.map(({ room, series, capacity }, index) => {
            const population = now == null ? null : populationAt(series, now);
            const peak = peaks[index];
            const hasValidCapacity = capacity > 0;
            const occupancyPercent = population !== null && hasValidCapacity
                ? Math.round((population / capacity) * 100)
                : null;
            return {
                id: room.id,
                name: room.name,
                capacity,
                hasValidCapacity,
                population,
                occupancyPercent,
                isOverCapacity: population !== null && hasValidCapacity && population > capacity,
                peakPopulation: peak?.[1] ?? null,
                peakTime: peak?.[0] ?? null,
            };
        });
    });

    hoveredStats = computed(() => findById(this.roomStats(), this.hoveredRoomId()) ?? null);
    selectedStats = computed(() => findById(this.roomStats(), this.selectedRoomId()) ?? null);
    inspectedStats = computed(() => findById(this.roomStats(), this.inspectedRoomId()) ?? null);

    private parsedActivities = computed(() => {
        if (!this.activities.hasValue()) return [];
        return this.activities.value().map(activity => ({
            activity,
            start: Date.parse(activity.start_time),
            end: Date.parse(activity.end_time),
        }));
    });

    activeActivities = computed(() => {
        const time = this.currentMs();
        if (time === null) return [];
        return this.parsedActivities()
            .filter(({ start, end }) => Number.isFinite(start) && Number.isFinite(end) && start <= time && time < end)
            .map(({ activity }) => activity);
    });
    // Activities for the hovered or persistently selected room.
    activities = httpResource<Activity[]>(() => {
        const id = this.inspectedRoomId();
        return id == null ? undefined : `/api/rooms/${encodeURIComponent(id)}/activities`;
    });
    // -------------------------------------------------------------------------

    private building = new THREE.Group();
    private ready = signal(false);
    private fitBuildingToView?: () => void;
    showLabels = signal(true);

    toggleLabels(): void {
        this.showLabels.update(v => !v);
    }

    resetView(): void {
        this.fitBuildingToView?.();
    }

    private clearBuilding(): void {
        disposeObject3D(this.building);
        this.building.clear();
        this.roomMeshes = [];
    }

    constructor() {
        afterNextRender(() => this.ngZone.runOutsideAngular(() => this.init()));

        // Always release owned building meshes and timers on destroy.
        this.destroyRef.onDestroy(() => {
            this.pausePlayback();
            this.clearBuilding();
        });

        // Rebuild whenever the room list changes (and once the scene exists)
        effect(() => {
            const rooms = this.rooms.hasValue() ? this.rooms.value() : [];
            if (this.ready()) this.buildRooms(rooms);
        });

        effect(() => {
            const now = this.currentMs();
            if (!this.ready()) return;
            for (const room of this.roomMeshes) paintRoom(room, now);
        });

        effect(() => {
            const visible = this.showLabels();
            this.building.traverse(obj => {
                if (obj.userData['isRoomLabel']) obj.visible = visible;
            });
        });

    }

    // Selector still emits a floor name; map it back to the floor's id
    handleFloorSelect = (name: string) => {
        const floor = this.floorList().find(f => f.name === name);
        if (floor) this.selectedFloorId.set(floor.id);
    };

    private init() {
        // Match the canvas, renderer and camera dimensions to avoid distortion.
        // Size the renderer to its CSS-controlled viewport (dashboard or overlay).
        //init
        let camera, scene, renderer, raycaster, controls, stats;
        const canvas = this.canvas().nativeElement;
        const viewport = this.mapViewport().nativeElement;

        const getViewerSize = () => ({
            width: Math.max(1, Math.round(viewport.clientWidth)),
            height: Math.max(1, Math.round(viewport.clientHeight)),
        });

        const initialSize = getViewerSize();
        canvas.style.display = 'block';
        canvas.style.width = `${initialSize.width}px`;
        canvas.style.height = `${initialSize.height}px`;

        camera = new THREE.PerspectiveCamera(
            60,
            initialSize.width / initialSize.height,
            1,
            2000
        );
        camera.position.set(0, 400, -120);

        scene = new THREE.Scene();
        const rawBg = window.getComputedStyle(document.body).getPropertyValue('--background').trim();
        const bgColor = new THREE.Color(rawBg || '#101820');
        scene.background = bgColor;
        const fog = new THREE.Fog(bgColor, 800, 2000);
        scene.fog = fog;

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);// maybe change with scale.x and .y
        renderer.setSize(initialSize.width, initialSize.height, false);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;

        // stats
        stats = new Stats();
        document.getElementById("info-box")?.appendChild(stats.dom);

        // ray caster
        raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2(10, 10);
        const info = document.getElementById("info-box");

        const onPointerMove = (event: PointerEvent) => {
            const rect = canvas.getBoundingClientRect();
            pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
            if (info) info.style.left = (event.clientX - info.offsetWidth / 2) + "px";
            if (info) info.style.top = (event.clientY - info.offsetHeight) + "px";
        };
        const onPointerLeave = () => pointer.set(10, 10);

        let pointerDownPos: { x: number; y: number } | null = null;
        const onPointerDown = (event: PointerEvent) => {
            pointerDownPos = { x: event.clientX, y: event.clientY };
        };
        const onPointerUp = (event: PointerEvent) => {
            if (!pointerDownPos) return;
            const moved = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
            pointerDownPos = null;
            if (moved >= 6) return;
            const rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const tap = new THREE.Vector2(
                ((event.clientX - rect.left) / rect.width) * 2 - 1,
                -((event.clientY - rect.top) / rect.height) * 2 + 1
            );
            raycaster.setFromCamera(tap, camera);
            const hit = raycaster.intersectObject(this.building, true)
                .find(result => result.object.userData['isRoomFloor']);
            const hitRoomId = hit?.object.userData['roomId'] ?? null;
            this.ngZone.run(() => {
                if (hitRoomId != null) this.toggleRoomSelection(hitRoomId);
                else this.clearRoomSelection();
            });
        };

        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerleave', onPointerLeave);
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointerup', onPointerUp);

        //controls
        controls = new MapControls(camera, renderer.domElement);

        controls.enableDamping = true; // an animation loop is required when either damping or auto-rotation are enabled
        controls.dampingFactor = 0.05;

        controls.screenSpacePanning = false;

        controls.minDistance = 10;
        controls.maxDistance = 700;

        controls.maxPolarAngle = Math.PI / 2;

        controls.enableZoom = false;

        this.fitBuildingToView = () => {
            if (this.building.children.length === 0) return;

            const bounds = new THREE.Box3().setFromObject(this.building);
            if (bounds.isEmpty()) return;

            const center = bounds.getCenter(new THREE.Vector3());
            const size = bounds.getSize(new THREE.Vector3());

            // Maintain a slightly angled, mostly top-down view.
            const direction = new THREE.Vector3(0, 400, -120).normalize();

            // Calculate the visible width and height at the chosen angle.
            const verticalFov = THREE.MathUtils.degToRad(camera.fov);
            const horizontalFov = 2 * Math.atan(
                Math.tan(verticalFov / 2) * camera.aspect
            );

            // Building footprint in world coordinates.
            const footprintWidth = Math.max(size.x, 1);
            const footprintDepth = Math.max(size.z, 1);

            // Account for the camera's viewing angle.
            const projectedHeight =
                footprintDepth * Math.abs(direction.y) +
                size.y * Math.abs(direction.z);

            const distanceForWidth =
                (footprintWidth / 2) / Math.tan(horizontalFov / 2);

            const distanceForHeight =
                (Math.max(projectedHeight, 1) / 2) /
                Math.tan(verticalFov / 2);

            // 20% padding around the building.
            const distance = Math.max(
                distanceForWidth,
                distanceForHeight,
                50
            ) * 1.2;

            controls.target.copy(center);
            camera.position.copy(center).addScaledVector(direction, distance);

            controls.maxDistance = Math.max(700, distance * 2);
            const maxSpan = Math.max(size.x, size.y, size.z, 1);
            camera.far = Math.max(2000, distance * 4, distance + maxSpan * 2);
            camera.updateProjectionMatrix();

            // Keep distance fog beyond the fitted building so large venues stay clearly visible.
            fog.near = Math.max(800, distance * 1.5);
            fog.far = Math.max(2000, distance * 3.5, camera.far);

            camera.lookAt(center);
            controls.update();
        };

        // building
        scene.add(this.building);
        this.ready.set(true);

        // lights
        const dirLight1 = new THREE.DirectionalLight(0xffffff, 3);

        dirLight1.position.set(-200, 400, 200);
        dirLight1.castShadow = true;

        // Shadow map quality
        dirLight1.shadow.mapSize.width = 2048;
        dirLight1.shadow.mapSize.height = 2048;

        // Shadow camera bounds
        dirLight1.shadow.camera.left = -600;
        dirLight1.shadow.camera.right = 600;
        dirLight1.shadow.camera.top = 600;
        dirLight1.shadow.camera.bottom = -600;

        dirLight1.shadow.camera.near = 1;
        dirLight1.shadow.camera.far = 1200;

        // Reduce shadow artifacts
        dirLight1.shadow.bias = -0.01;
        dirLight1.shadow.radius = 5.7;

        scene.add(dirLight1);

        const ambientLight = new THREE.AmbientLight(0x999999);
        scene.add(ambientLight);

        // animate
        let INTERSECTED: any;

        renderer.setAnimationLoop(() => {
            if (INTERSECTED && !INTERSECTED.parent) INTERSECTED = null; // removed by buildRooms

            raycaster.setFromCamera(pointer, camera);
            // Only room surfaces show occupancy data. Walls never turn green on hover.
            const hit = raycaster.intersectObject(this.building, true)
                .find(result => result.object.userData['isRoomFloor']);
            if (hit?.object !== INTERSECTED) {
                if (INTERSECTED) INTERSECTED.material.emissive.setHex(INTERSECTED.currentHex);
                INTERSECTED = hit?.object ?? null;

                // Drives the activities resource (only fires when the hovered room changes)
                this.hoveredRoomId.set(INTERSECTED?.userData['roomId'] ?? null);

                if (INTERSECTED) {
                    INTERSECTED.currentHex = INTERSECTED.material.emissive.getHex();
                    INTERSECTED.material.emissive.setHex(0x171717); // slight brightening, not green
                    if (info) {
                        info.style.opacity = "1";

                    }
                } else if (info) info.style.opacity = "0";
            }

            controls.update();
            renderer.render(scene, camera);
            stats.update();
        });

        // Resize to the actual displayed viewer size. Observe the parent rather
        // than the canvas to avoid resize feedback loops.
        const resize = () => {
            const { width, height } = getViewerSize();
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            renderer.setSize(width, height, false);
            this.fitBuildingToView?.();
        };
        const observer = new ResizeObserver(resize);
        observer.observe(viewport);
        window.addEventListener('resize', resize);
        resize();

        let destroyed = false;
        let loadedModel: THREE.Object3D | null = null;

        // add chair
        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/'); // leading slash, same reason as before

        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);

        gltfLoader.load('/3d/alligator.glb', (gltf) => {
            if (destroyed) {
                disposeObject3D(gltf.scene);
                return;
            }
            const obj = gltf.scene;
            obj.position.set(100, 9.5, 100);
            obj.scale.setScalar(25);
            obj.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                    child.castShadow = true;
                    //child.receiveShadow = true;
                }
            });
            loadedModel = obj;
            scene.add(obj);
        });

        // Free GPU, worker, DOM, and control resources when the component is removed.
        this.destroyRef.onDestroy(() => {
            destroyed = true;
            this.pausePlayback();
            renderer.setAnimationLoop(null);
            canvas.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerleave', onPointerLeave);
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('pointerup', onPointerUp);
            observer.disconnect();
            window.removeEventListener('resize', resize);
            controls.dispose();
            stats.dom.remove();
            dracoLoader.dispose();
            if (loadedModel) {
                scene.remove(loadedModel);
                disposeObject3D(loadedModel);
                loadedModel = null;
            }
            this.clearBuilding();
            dirLight1.shadow.map?.dispose();
            scene.clear();
            renderer.dispose();
            this.fitBuildingToView = undefined;
        });
    }

    private movePoint(point: Point, angle: number, distance: number): Point {
        return {
            x: point.x + Math.cos(angle) * distance,
            y: point.y + Math.sin(angle) * distance
        };
    }

    private createWallFromPoints2(
        points: Point[],
        wall_top = 50,
        wall_bottom = 0,
        wall_width = 10
    ) {
        const half_wall_width = wall_width / 2;

        if (points.length < 2) return;

        // Closed loop if the last point returns to the first
        const first = points[0], lastP = points[points.length - 1];
        const closed = points.length > 2 && Math.hypot(first.x - lastP.x, first.y - lastP.y) < 1e-6;
        if (closed) points.pop();
        const n = points.length;
        const wall_segment_count = closed ? n : n - 1;

        const direction = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);

        // Left/right offset corners for every point
        const corners = points.map((p, i) => {
            const prev = i > 0 ? points[i - 1] : closed ? points[n - 1] : null;
            const next = i < n - 1 ? points[i + 1] : closed ? points[0] : null;

            let angle: number, dist = half_wall_width;
            if (prev && next) {
                const dIn = direction(prev, p), dOut = direction(p, next);
                let turn = Math.atan2(Math.sin(dOut - dIn), Math.cos(dOut - dIn));
                angle = dIn + turn / 2;
                dist = Math.min(half_wall_width / Math.cos(turn / 2), wall_width * 2);
            } else {
                angle = prev ? direction(prev, p) : direction(p, next!);
            }
            return {
                left: this.movePoint(p, angle + Math.PI / 2, dist),
                right: this.movePoint(p, angle - Math.PI / 2, dist)
            };
        });

        const positions: number[] = [];
        const indices: number[] = [];
        const addHeight = (p: Point, h: number) => [p.x, h, -p.y];
        const addPlanePoints = (a: number[], b: number[], c: number[], d: number[]) => {
            const i = positions.length / 3;
            positions.push(...a, ...b, ...c, ...d);
            indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
        };

        for (let s = 0; s < wall_segment_count; s++) {
            const A = corners[s], B = corners[(s + 1) % n];

            // top
            addPlanePoints(addHeight(A.left, wall_top), addHeight(B.left, wall_top), addHeight(B.right, wall_top), addHeight(A.right, wall_top));
            // bottom (visible if the wall floats above the ground)
            addPlanePoints(addHeight(A.right, wall_bottom), addHeight(B.right, wall_bottom), addHeight(B.left, wall_bottom), addHeight(A.left, wall_bottom));
            // left face
            addPlanePoints(addHeight(A.left, wall_bottom), addHeight(B.left, wall_bottom), addHeight(B.left, wall_top), addHeight(A.left, wall_top));
            // right face
            addPlanePoints(addHeight(B.right, wall_bottom), addHeight(A.right, wall_bottom), addHeight(A.right, wall_top), addHeight(B.right, wall_top));
        }

        // End caps for open walls
        if (!closed) {
            const s = corners[0], e = corners[n - 1];
            addPlanePoints(addHeight(s.right, wall_bottom), addHeight(s.left, wall_bottom), addHeight(s.left, wall_top), addHeight(s.right, wall_top));
            addPlanePoints(addHeight(e.left, wall_bottom), addHeight(e.right, wall_bottom), addHeight(e.right, wall_top), addHeight(e.left, wall_top));
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();

        const mesh = new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: "#eeeeee", side: THREE.DoubleSide })
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.building.add(mesh);
    }

    private parseSvgPath2(svgpath: string, makeWalls = true) {
        const tokens = svgpath.trim().split(/[\s,]+/);
        const roomShape = new THREE.Shape();
        let i = 0;
        let initial_point: Point | null = null;
        let previous_point: Point | null = null;

        const num = () => {
            const v = parseFloat(tokens[i++]);
            if (Number.isNaN(v)) throw new Error(`Expected number at token ${i - 1}. Invalid svg path.`);
            return v;
        };

        let pointPaths = [];
        let tempPath: { x: number, y: number }[] = [];

        while (i < tokens.length) {
            const cmd = tokens[i++];
            switch (cmd) {
                case 'M': {
                    // floor
                    const x = num(), y = num();
                    roomShape.moveTo(x, y);

                    // walls
                    if (tempPath.length > 0) {
                        pointPaths.push(tempPath);
                    }
                    tempPath = [{ x: x, y: y }];

                    if (!initial_point) initial_point = { x: x, y: y };
                    previous_point = { x: x, y: y };
                    break;
                }
                case 'L': {
                    // floor
                    const x = num(), y = num();
                    roomShape.lineTo(x, y);

                    // walls
                    tempPath.push({ x: x, y: y });

                    previous_point = { x: x, y: y };
                    break;
                }
                case 'C': {
                    // floor
                    const x1 = num(), y1 = num();
                    const x2 = num(), y2 = num();
                    const x = num(), y = num();
                    roomShape.bezierCurveTo(x1, y1, x2, y2, x, y);

                    // walls
                    if (!previous_point) previous_point = { x: 0, y: 0 };
                    const curve = new THREE.CubicBezierCurve(
                        new THREE.Vector2(previous_point.x, previous_point.y),
                        new THREE.Vector2(x1, y1),
                        new THREE.Vector2(x2, y2),
                        new THREE.Vector2(x, y)
                    );
                    const segments = Math.max(4, Math.ceil(curve.getLength() / 5));  // roughly one wall segment per 5 units
                    const pts = curve.getSpacedPoints(segments);

                    for (let k = 1; k < pts.length; k++) {// skip first point as that is current position
                        tempPath.push({ x: pts[k].x, y: pts[k].y });
                    }

                    previous_point = { x: x, y: y };
                    break;
                }
                case 'Z':
                case 'z':
                    // floor
                    roomShape.closePath();

                    // walls
                    if (!initial_point) throw new Error("Was unable to initialise something when building map from svg path.");
                    tempPath.push(initial_point);
                    pointPaths.push(tempPath);
                    tempPath = [];
                    break;
                default:
                    throw new Error(`Unsupported path command: ${cmd}`);
            }
        }
        if (tempPath.length > 0) {
            pointPaths.push(tempPath);
        }
        if (makeWalls) for (const p of pointPaths) this.createWallFromPoints2(p);
        return roomShape;
    }

    private roomMeshes: RoomMesh[] = [];

    private buildRooms(rooms: Room[]) {
        // Free the previous floor's GPU resources
        this.clearBuilding();

        const room_shape_quality = 10;
        const now = untracked(this.currentMs);
        const cachedById = new globalThis.Map<string, Series>();
        for (const entry of untracked(this.parsedRooms)) {
            cachedById.set(String(entry.room.id), entry.series);
        }

        for (const room of rooms) {
            // One malformed shape shouldn't blank the whole floor
            let shape: THREE.Shape;
            try {
                shape = this.parseSvgPath2(room.shape);
            } catch (err) {
                console.warn(`Skipping room "${room.name}" (id ${room.id}): invalid shape`, err);
                continue;
            }

            const mesh = new THREE.Mesh(
                new THREE.ShapeGeometry(shape, room_shape_quality),
                new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
            );
            mesh.receiveShadow = true;
            mesh.name = room.name;
            mesh.userData['isRoomFloor'] = true;
            mesh.userData['roomId'] = room.id;
            mesh.rotation.x = -Math.PI / 2;
            this.building.add(mesh);

            // Add a floating 3D room label centered over the room floor.
            mesh.geometry.computeBoundingBox();
            if (mesh.geometry.boundingBox) {
                const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
                // After -90deg X rotation, local (x, y, 0) maps to world (x, 0, -y).
                const sprite = createRoomLabelSprite(room.name, new THREE.Vector3(center.x, 0, -center.y));
                if (sprite) {
                    sprite.visible = untracked(this.showLabels);
                    this.building.add(sprite);
                }
            }

            const entry: RoomMesh = {
                mesh,
                series: cachedById.get(String(room.id)) ?? toSeries(room.occupancy),
                maxOccupancy: Number(room.max_occupancy),
            };
            paintRoom(entry, now); // correct colour immediately, before the slider moves
            this.roomMeshes.push(entry);
        }
        this.fitBuildingToView?.();

    }
}
