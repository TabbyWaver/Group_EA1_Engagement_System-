import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild, input, untracked } from '@angular/core';
import { computed, effect, signal } from '@angular/core';
import * as THREE from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Floors, Room } from '../../models/events';
import { Selector } from '../selector/selector';

type Point = {x: number; y: number};

const GREEN = new THREE.Color('#2ecc40');
const RED   = new THREE.Color('#ff2020');

// t = 0 → green, t = 1 → red. Writes into `target` to avoid allocating per frame.
function colourAt(t: number, target = new THREE.Color()) {
    return target.copy(GREEN).lerpHSL(RED, t);
}

@Component({
    imports: [Selector],
    selector: 'app-map',
    styleUrl: './map.css',
    templateUrl: './map.html',
})
export class Map {
    progress = signal(0); // 0–100, driven by the slider

    onScrub(event: Event) {
        this.progress.set((event.target as HTMLInputElement).valueAsNumber);
    }

    private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('threeCanvas');
    private destroyRef = inject(DestroyRef);
    private ngZone = inject(NgZone);

    floors = input<Floors>({});

    private floorOrder = ['ground', 'first', 'second'];
    floorNames = computed(() =>
        Object.keys(this.floors()).sort((a, b) => {
            const ia = this.floorOrder.indexOf(a), ib = this.floorOrder.indexOf(b);
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        })
    );

    private selectedFloor = signal<string | null>(null);
    currentFloor = computed(() => {
        const sel = this.selectedFloor();
        return sel && this.floorNames().includes(sel) ? sel : this.floorNames()[0];
    });

    private building = new THREE.Group();
    private ready = signal(false);

    constructor() {
        afterNextRender(() => this.ngZone.runOutsideAngular(() => this.init()));

        // Rebuild whenever the data or floor changes (and once the scene exists)
        effect(() => {
            const rooms = this.floors()[this.currentFloor()] ?? [];
            if (this.ready()) this.buildRooms(rooms);
        });

        effect(() => {
            const t = this.progress() / 100;
            if (!this.ready()) return;
            for (const mesh of this.roomMeshes) colourAt(t, mesh.material.color);
        });
    }

    handleFloorSelect = (floor: string) => {
        this.selectedFloor.set(floor);
    };

    private init() {
        const scale = {x: 1, y: 0.8}

        //init
        let camera, scene, renderer, raycaster, controls, stats;
        const canvas = this.canvas().nativeElement;

        canvas.style.marginLeft = 50-50*scale.x + "vw";
        canvas.style.width = 100*scale.x + '%';

        camera = new THREE.PerspectiveCamera( 60, window.innerWidth*scale.x / (window.innerHeight*scale.y), 1, 2000 );
        camera.position.set( 0, 650, -200 );

        scene = new THREE.Scene();
        scene.background = new THREE.Color(window.getComputedStyle(document.body).getPropertyValue('--background'));
        scene.fog = new THREE.Fog(  new THREE.Color(window.getComputedStyle(document.body).getPropertyValue('--background')), 800, 2000 );

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);// maybe change with scale.x and .y
        renderer.setSize( window.innerWidth*scale.x, window.innerHeight*scale.y );
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;

        // stats
        stats = new Stats();
        document.getElementById("info-box")?.appendChild( stats.dom );

        // ray caster
        raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2(10, 10);
        const info = document.getElementById("info-box");

        const onPointerMove = (event: PointerEvent) => {
            const rect = canvas.getBoundingClientRect();
            pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
            if (info) info.style.left = (event.clientX - info.offsetWidth/2 ) + "px";
            if (info) info.style.top = (event.clientY - info.offsetHeight ) + "px";
        };
        const onPointerLeave = () => pointer.set(10, 10);

        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerleave', onPointerLeave);

        //controls
        controls = new MapControls( camera, renderer.domElement );

        controls.enableDamping = true; // an animation loop is required when either damping or auto-rotation are enabled
        controls.dampingFactor = 0.05;

        controls.screenSpacePanning = false;

        controls.minDistance = 10;
        controls.maxDistance = 700;

        controls.maxPolarAngle = Math.PI / 2;

        controls.enableZoom = true;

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
                if (INTERSECTED) {
                    INTERSECTED.currentHex = INTERSECTED.material.emissive.getHex();
                    INTERSECTED.material.emissive.setHex(0x171717); // slight brightening, not green
                    if (info) {
                        info.style.opacity = "1";
                        info.children[0].textContent = INTERSECTED.name;
                    }
                } else if (info) info.style.opacity = "0";
            }

            controls.update();
            renderer.render(scene, camera);
            stats.update();
        });

        // resize
        const resize = () => {
            camera.aspect = window.innerWidth*scale.x / (window.innerHeight*scale.y);
            camera.updateProjectionMatrix();
            renderer.setSize( window.innerWidth*scale.x, window.innerHeight*scale.y );
            canvas.style.marginLeft = 50-50*scale.x + "vw";
            canvas.style.width = 100*scale.x + '%';
        };
        const observer = new ResizeObserver(resize);
        observer.observe(canvas);
        resize();

        // Free GPU resources when the component is removed (e.g. navigating away)
        this.destroyRef.onDestroy(() => {
            renderer.setAnimationLoop(null);
            canvas.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerleave', onPointerLeave);
            observer.disconnect();
            renderer.dispose();
        });

        // add chair
        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/'); // leading slash, same reason as before

        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);

        gltfLoader.load('/3d/library-chair.glb', (gltf) => {
            const obj = gltf.scene;
            obj.position.set(100,11.5,100);
            obj.scale.setScalar(25);
            obj.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                    child.castShadow = true;
                    //child.receiveShadow = true;
                }
            });
            scene.add(obj);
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
        let initial_point: Point|null = null;
        let previous_point: Point|null = null;

        const num = () => {
            const v = parseFloat(tokens[i++]);
            if (Number.isNaN(v)) throw new Error(`Expected number at token ${i - 1}. Invalid svg path.`);
            return v;
        };

        let pointPaths = [];
        let tempPath: {x: number, y: number}[] = [];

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

                    if (!initial_point) initial_point = {x: x, y: y};
                    previous_point = {x: x, y: y};
                    break;
                }
                case 'L': {
                    // floor
                    const x = num(), y = num();
                    roomShape.lineTo(x, y);

                    // walls
                    tempPath.push({ x: x, y: y });

                    previous_point = {x: x, y: y};
                    break;
                }
                case 'C': {
                    // floor
                    const x1 = num(), y1 = num();
                    const x2 = num(), y2 = num();
                    const x = num(), y = num();
                    roomShape.bezierCurveTo(x1, y1, x2, y2, x, y);

                    // walls
                    if (!previous_point) previous_point = {x:0, y:0};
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

                    previous_point = {x: x, y: y};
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

    private roomFill(room: Room): string {
        // Each room has its own occupancy and capacity. Existing rooms retain
        // their original colour until occupancy data is available.
        if (room.capacity == null || room.occupancy == null || room.capacity <= 0) {
            return '#fa3095';
        }
        const percent = (room.occupancy / room.capacity);
        const red = Math.floor(Math.min(139 + 116 * percent, 255)).toString(16);
        const green = Math.floor(Math.max(150 - 150*percent, 0)).toString(16);
        const blue = Math.floor(Math.max(59 - 59*percent, 0)).toString(16);
        return '#'+red+green+blue;
    }

    private roomMeshes: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>[] = [];

    private buildRooms(rooms: Room[]) {
        // Free the previous floor's GPU resources
        this.building.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            obj.material.dispose();
        }
        });
        this.building.clear();

        const room_shape_quality = 10;

        this.roomMeshes = [];
        const t = untracked(this.progress) / 100;

        for (const room of rooms) {
            const shape = this.parseSvgPath2(room.svgpath);
            const mesh = new THREE.Mesh(
                new THREE.ShapeGeometry(shape, room_shape_quality),
                new THREE.MeshStandardMaterial({ color: colourAt(t), side: THREE.DoubleSide })
            );
            mesh.receiveShadow = true;
            mesh.name = room.name;
            mesh.userData['isRoomFloor'] = true;
            mesh.rotation.x = -Math.PI / 2;
            this.building.add(mesh);
            this.roomMeshes.push(mesh);
        }
    }
}
