import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild, input } from '@angular/core';
import { computed, effect, signal } from '@angular/core';
import * as THREE from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Floors, Room } from '../../models/events';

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
        scene.add( axesHelper,gridHelper );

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
        dirLight1.shadow.bias = 0.001;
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
            bias: 0.001,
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

    private createWall(x: number, y: number, depth: number, width: number, rotation: number) {
        let mesh = new THREE.Mesh( new THREE.BoxGeometry(depth+width, 50, width), new THREE.MeshStandardMaterial({color: "#eeeeee"}) );
        mesh.position.set(x, 25, -y);
        mesh.rotateY(-rotation);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        this.building.add( mesh );
    }

    private addWallSegment(x0: number, y0: number, x1: number, y1: number, wallWidth: number) {
        const dx = x1 - x0, dy = y1 - y0;
        const length = Math.hypot(dx, dy);
        if (length < 1e-6) return;   // skip zero-length segments
        this.createWall((x0 + x1) / 2, (y0 + y1) / 2, length, wallWidth, -Math.atan2(dy, dx));
    }

    private parseSvgPath2(svgpath: string) {
        const wall_width = 10;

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
                    break;
                }
                case 'L': {
                    const x = num(), y = num();
                    roomShape.lineTo(x, y);

                    let hypotenuse = Math.sqrt(Math.pow(x - cx, 2)+Math.pow(y - cy, 2))
                    this.createWall(cx+(x-cx)/2, cy+(y-cy)/2, hypotenuse, wall_width, Math.asin((y-cy)/hypotenuse))

                    cx=x;
                    cy=y;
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
                    const segments = Math.max(4, Math.ceil(curve.getLength() / 20));  // roughly one piece per 20 units
                    const pts = curve.getSpacedPoints(segments);
                    for (let k = 1; k < pts.length; k++) {
                        this.addWallSegment(pts[k - 1].x, pts[k - 1].y, pts[k].x, pts[k].y, wall_width);
                    }

                    cx = x;
                    cy = y;
                    break;
                }
                case 'Z':
                case 'z':
                    roomShape.closePath();

                    let hypotenuse = Math.sqrt(Math.pow(ix - cx, 2)+Math.pow(iy - cy, 2))
                    this.createWall(cx+(ix-cx)/2, cy+(iy-cy)/2, hypotenuse, wall_width, Math.asin((iy-cy)/hypotenuse))
                    break;
                default:
                    throw new Error(`Unsupported path command: ${cmd}`);
            }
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
