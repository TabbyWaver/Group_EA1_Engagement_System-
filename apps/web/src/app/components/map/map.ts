import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild, input } from '@angular/core';
import { computed, effect, signal } from '@angular/core';
import * as THREE from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Floors, Room } from '../../models/events';

type PlaneMesh = { p1: {x: number; y: number}; p2: {x: number; y: number}; p3: {x: number; y: number}; p4: {x: number; y: number} };

@Component({
    imports: [],
    selector: 'app-map',
    styleUrl: './map.css',
    templateUrl: './map.html',
})
export class Map {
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
    }

    switchFloor(floor: string): void {
        this.selectedFloor.set(floor);
    }

    private init() {
        const scale = {x: 1, y: 0.8}

        //init
        let camera, scene, renderer, controls;
        const canvas = this.canvas().nativeElement;

        canvas.style.marginLeft = 50-50*scale.x + "vw";
        canvas.style.width = 100*scale.x + '%';

        camera = new THREE.PerspectiveCamera( 60, window.innerWidth*scale.x / (window.innerHeight*scale.y), 1, 1000 );
        camera.position.set( 0, 650, -200 );

        scene = new THREE.Scene();
        scene.background = new THREE.Color(window.getComputedStyle(document.body).getPropertyValue('--background'));

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);// maybe change with scale.x and .y
        renderer.setSize( window.innerWidth*scale.x, window.innerHeight*scale.y );
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;

        // helpers
        const size = 1000;
        const divisions = 10;
        const gridHelper = new THREE.GridHelper( size, divisions );
        const axesHelper = new THREE.AxesHelper( 50 );
        //scene.add( axesHelper,gridHelper );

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
        renderer.setAnimationLoop(time => {
            controls.update();
            renderer.render(scene, camera);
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
            observer.disconnect();
            renderer.dispose();
            gui.destroy();
        });

        //gui
        const gui = new GUI({ title: 'Shadow Controls' });

        const shadowSettings = {
            enabled: true,
            lightIntensity: 3,
            shadowMapSize: 2048,
            bias: -0.01,
            radius: 4,
            cameraBounds: 600,
            lightX: -200,
            lightY: 400,
            lightZ: 200
        };

        const shadowFolder = gui.addFolder('Shadows');

        shadowFolder.add(shadowSettings, 'enabled')
            .onChange(value => {
                renderer.shadowMap.enabled = value;
            });

        shadowFolder.add(shadowSettings, 'lightIntensity', 0, 10)
            .onChange(value => {
                dirLight1.intensity = value;
            });

        shadowFolder.add(shadowSettings, 'shadowMapSize',
            [512, 1024, 2048, 4096])
            .onChange(value => {
                dirLight1.shadow.mapSize.set(value, value);

                // Recreate the shadow map at the new resolution
                if (dirLight1.shadow.map) {
                    dirLight1.shadow.map.dispose();
                    dirLight1.shadow.map = null;
                }
                dirLight1.shadow.needsUpdate = true;
            });

        shadowFolder.add(shadowSettings, 'bias', -0.01, 0.01, 0.0001)
            .onChange(value => {
                dirLight1.shadow.bias = value;
            });

        shadowFolder.add(shadowSettings, 'radius', 0, 10)
            .onChange(value => {
                dirLight1.shadow.radius = value;
            });

        shadowFolder.add(shadowSettings, 'cameraBounds', 100, 1000)
            .onChange(value => {
                const camera = dirLight1.shadow.camera;
                const bounds = value;

                camera.left = -bounds;
                camera.right = bounds;
                camera.top = bounds;
                camera.bottom = -bounds;

                camera.updateProjectionMatrix();
            });

        const lightFolder = gui.addFolder('Light Position');

        lightFolder.add(shadowSettings, 'lightX', -1000, 1000)
            .onChange(value => {
                dirLight1.position.x = value;
            });

        lightFolder.add(shadowSettings, 'lightY', 0, 1000)
            .onChange(value => {
                dirLight1.position.y = value;
            });

        lightFolder.add(shadowSettings, 'lightZ', -1000, 1000)
            .onChange(value => {
                dirLight1.position.z = value;
            });

        gui.close();
    }

    private movePoint(point: { x: number, y: number }, angle: number, distance: number): { x: number, y: number } {
        return {
            x: point.x + Math.cos(angle) * distance,
            y: point.y + Math.sin(angle) * distance
        };
    }

    private createWallFromPoints2(
        input: { x: number, y: number }[],
        defaultHeight = 100,
        defaultBase = 0,
        wall_width = 10
    ) {
        const half = wall_width / 2;
        const maxMiter = half * 4; // stops spikes on very sharp corners

        // Drop consecutive duplicates (zero-length segments)
        const points: { x: number, y: number }[] = [];
        for (const p of input) {
            const last = points[points.length - 1];
            if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-6) points.push(p);
        }
        if (points.length < 2) return;

        // Closed loop if the last point returns to the first
        const first = points[0], lastP = points[points.length - 1];
        const closed = points.length > 2 && Math.hypot(first.x - lastP.x, first.y - lastP.y) < 1e-6;
        if (closed) points.pop();
        const n = points.length;

        const dir = (a: { x: number, y: number }, b: { x: number, y: number }) => Math.atan2(b.y - a.y, b.x - a.x);

        // Left/right offset corners for every point
        const corners = points.map((p, i) => {
            const prev = i > 0 ? points[i - 1] : closed ? points[n - 1] : null;
            const next = i < n - 1 ? points[i + 1] : closed ? points[0] : null;

            let angle: number, dist = half;
            if (prev && next) {
                const dIn = dir(prev, p), dOut = dir(p, next);
                let turn = Math.atan2(Math.sin(dOut - dIn), Math.cos(dOut - dIn));
                angle = dIn + turn / 2;
                dist = Math.min(half / Math.cos(turn / 2), maxMiter);
            } else {
                angle = prev ? dir(prev, p) : dir(p, next!);
            }
            return {
                left: this.movePoint(p, angle + Math.PI / 2, dist),
                right: this.movePoint(p, angle - Math.PI / 2, dist),
                bottom: defaultBase,
                top: (defaultBase) + (defaultHeight),
            };
        });

        const positions: number[] = [];
        const indices: number[] = [];
        const v = (p: { x: number, y: number }, h: number) => [p.x, h, -p.y];
        const addQuad = (a: number[], b: number[], c: number[], d: number[]) => {
            const i = positions.length / 3;
            positions.push(...a, ...b, ...c, ...d);
            indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
        };

        const segCount = closed ? n : n - 1;
        for (let s = 0; s < segCount; s++) {
            const A = corners[s], B = corners[(s + 1) % n];

            // top
            addQuad(v(A.left, A.top), v(B.left, B.top), v(B.right, B.top), v(A.right, A.top));
            // bottom (visible if the wall floats above the ground)
            addQuad(v(A.right, A.bottom), v(B.right, B.bottom), v(B.left, B.bottom), v(A.left, A.bottom));
            // left face
            addQuad(v(A.left, A.bottom), v(B.left, B.bottom), v(B.left, B.top), v(A.left, A.top));
            // right face
            addQuad(v(B.right, B.bottom), v(A.right, A.bottom), v(A.right, A.top), v(B.right, B.top));
        }

        // End caps for open walls
        if (!closed) {
            const s = corners[0], e = corners[n - 1];
            addQuad(v(s.right, s.bottom), v(s.left, s.bottom), v(s.left, s.top), v(s.right, s.top));
            addQuad(v(e.left, e.bottom), v(e.right, e.bottom), v(e.right, e.top), v(e.left, e.top));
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

    private createWallFromPoints(points: { x: number, y: number }[], defaultHeight = 50, defaultBase = 0, wall_width = 10) {
        const half = wall_width / 2;

        let bases = [];
        let currentBase = null;
        let currentPosition = null;
        let currentDirection = null;
        for (const p of points) {
            if (currentPosition) {
                let newDirection = Math.atan2(p.y - currentPosition.y, p.x - currentPosition.x);
                if (currentDirection !== null && currentBase) {
                    let average_angle = Math.atan2(Math.sin(currentDirection) + Math.sin(newDirection), Math.cos(currentDirection) + Math.cos(newDirection));
                    const halfTurn = Math.abs(newDirection - average_angle);
                    let temp_ps = { p1: this.movePoint(currentPosition, average_angle+Math.PI/2, (wall_width / 2) / Math.cos(halfTurn)), p2: this.movePoint(currentPosition, average_angle-Math.PI/2, (wall_width / 2) / Math.cos(halfTurn)) };
                    bases.push({p1: currentBase.p1, p2: currentBase.p2, p3: temp_ps.p1, p4: temp_ps.p2});
                    currentBase = temp_ps;
                } else {
                    currentBase = { p1: this.movePoint(currentPosition, newDirection+Math.PI/2, wall_width/2), p2: this.movePoint(currentPosition, newDirection-Math.PI/2, wall_width/2) };
                }
                currentDirection = newDirection;
            }
            currentPosition = p;
        }
        if (currentBase && currentPosition && currentDirection!== null) {
            bases.push({p1: currentBase.p1, p2: currentBase.p2, p3: this.movePoint(currentPosition, currentDirection+Math.PI/2, wall_width/2), p4: this.movePoint(currentPosition, currentDirection-Math.PI/2, wall_width/2)});
        }

        const geometry = new THREE.BufferGeometry();
        let corners = [];
        let indices = [];
        let i=0;
        for (const b of bases) {
            corners.push(
                b.p1.x, 100, -b.p1.y,
                b.p2.x, 100, -b.p2.y,
                b.p3.x, 100, -b.p3.y,
                b.p4.x, 100, -b.p4.y,
            );
            indices.push(i+0, i+1, i+3,  i+0, i+3, i+2);
            i+=4;
        }
        const vertices = new Float32Array(corners);
        geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals(); // needed for lighting

        let mesh = new THREE.Mesh( geometry, new THREE.MeshStandardMaterial({color: "#633838", side: THREE.DoubleSide}) );
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        this.building.add( mesh );
    }

    private parseSvgPath2(svgpath: string) {
        const tokens = svgpath.trim().split(/[\s,]+/);
        const roomShape = new THREE.Shape();
        let i = 0;
        let ix = 99.9998;
        let iy = 99.9998;
        let cx = 0;
        let cy = 0;

        const num = () => {
            const v = parseFloat(tokens[i++]);
            if (Number.isNaN(v)) throw new Error(`Expected number at token ${i - 1}`);
            return v;
        };

        let pointPaths = [];
        let tempPath: {x: number, y: number}[] = [];

        while (i < tokens.length) {
            const cmd = tokens[i++];
            switch (cmd) {
                case 'M': {
                    const x = num(), y = num();
                    roomShape.moveTo(x, y);

                    if (ix == 99.9998) {
                        ix = x;
                        iy = y;
                    }

                    cx=x;
                    cy=y;

                    if (tempPath.length > 0) {
                        pointPaths.push(tempPath);
                    }
                    tempPath = [{ x: x, y: y }];
                    break;
                }
                case 'L': {
                    const x = num(), y = num();
                    roomShape.lineTo(x, y);


                    cx=x;
                    cy=y;

                    tempPath.push({ x: x, y: y });
                    break;
                }
                case 'C': {
                    const x1 = num(), y1 = num();
                    const x2 = num(), y2 = num();
                    const x = num(), y = num();
                    roomShape.bezierCurveTo(x1, y1, x2, y2, x, y);

                    const curve = new THREE.CubicBezierCurve(
                        new THREE.Vector2(cx, cy),
                        new THREE.Vector2(x1, y1),
                        new THREE.Vector2(x2, y2),
                        new THREE.Vector2(x, y)
                    );
                    const segments = Math.max(4, Math.ceil(curve.getLength() / 5));  // roughly one piece per 20 units
                    const pts = curve.getSpacedPoints(segments);

                    cx = x;
                    cy = y;

                    // pts[0] is the current point, already in tempPath, so skip it
                    for (let k = 1; k < pts.length; k++) {
                        tempPath.push({ x: pts[k].x, y: pts[k].y });
                    }
                    break;
                }
                case 'Z':
                case 'z':
                    roomShape.closePath();


                    tempPath.push({ x: ix, y: iy });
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
        for (const p of pointPaths) {
            this.createWallFromPoints2(p);
        }

        return roomShape;
    }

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

        for (const room of rooms) {
            let mesh;
            mesh = new THREE.Mesh( new THREE.ShapeGeometry( this.parseSvgPath2(room.svgpath), room_shape_quality ), new THREE.MeshStandardMaterial({color: room.color}) );
            mesh.receiveShadow = true;
            this.building.add( mesh );
            mesh.rotation.x = -Math.PI/2;
        }
    }
}
