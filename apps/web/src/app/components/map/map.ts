import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild } from '@angular/core';
import * as THREE from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { MapControls } from 'three/addons/controls/MapControls.js';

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

    constructor() {
        // Runs once, in the browser only, after the canvas is in the page
        afterNextRender(() => this.ngZone.runOutsideAngular(() => this.init()));
    }

    floors: string[] = ['ground', 'first', 'second'];
    selectedFloor: string = 'ground';

    switchFloor(floor?: string): void {
        if (floor) {
            this.selectedFloor = floor;
        }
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

        controls.minDistance = 100;
        controls.maxDistance = 700;

        controls.maxPolarAngle = Math.PI / 2;

        controls.enableZoom = false;

        // building

        const wall_width = 10;
        const rooms = [
            {type: "floor", origin: {x:-50, y:-225}, size: {x:100, y:150}, color: "#dd6f25", doors: [[{offset:25, width: 50}], [{offset:100, width: 50}], [{offset:0, width: 100}]]},
            {type: "floor", origin: {x:-50, y:-125}, size: {x:600, y:50}, color: "#dd6f25", doors: [[{offset:0, width: 150}, {offset:100, width: 100}, {offset:100, width: 50}, {offset:25, width: 50}], [{offset:0, width: 50}], [{offset:500, width: 50}], [{offset:0, width: 50}]]},
            {type: "floor", origin: {x:-150, y:-225}, size: {x:100, y:150}, color: "#dd2525", doors: [[], [], [], [{offset:100, width: 50}]]},
            {type: "floor", origin: {x:75, y:-225}, size: {x:150, y:150}, color: "#dd2525", doors: [[], [], [{offset:100, width: 50}]]},
            {type: "floor", origin: {x:-450, y:-200}, size: {x:200, y:200}, color: "#dd2525", doors: [[], [], [], [{offset:150, width: 50}]]},
            {type: "floor", origin: {x:450, y:-200}, size: {x:400, y:200}, color: "#dd2525", doors: [[], [{offset:0, width: 200}]]},
            {type: "floor", origin: {x:0, y:100}, size: {x:800, y:400}, color: "#25dd78", doors: [[{offset:550, width: 50}]]},
            {type: "floor", origin: {x:-275, y:-225}, size: {x:150, y:150}, color: "#7b25dd", doors: [[], [], [{offset:0, width: 150}]]},
            {type: "floor", origin: {x:200, y:-225}, size: {x:100, y:150}, color: "#256fdd", doors: [[], [], [{offset:25, width: 50}]]},
        ];

        for (const room of rooms) {
            let mesh;
            mesh = new THREE.Mesh( new THREE.PlaneGeometry( room.size.x, room.size.y ), new THREE.MeshStandardMaterial({color: room.color}) );
            mesh.receiveShadow = true;
            scene.add( mesh );
            mesh.position.set(room.origin.x, 0, room.origin.y);
            mesh.rotation.x = -Math.PI/2;
            for (let i=0;i<4;i++) {
                let target_width = i%2 ? room.size.y : room.size.x;
                let remaining_width = target_width;
                if (room.doors[i]) {
                    for (const door of room.doors[i]) {
                        if (door.offset > 0) {
                            mesh = new THREE.Mesh( new THREE.BoxGeometry(door.offset*(1-i%2)+wall_width, 50, door.offset*(i%2)+wall_width), new THREE.MeshStandardMaterial({color: "#eeeeee"}) );
                            mesh.position.set(room.origin.x+room.size.x*(i%2)*(i-2)/2 + (target_width/2 - remaining_width + door.offset/2)*(1-i%2), 25, room.origin.y+room.size.y*(1-i%2)*(i-1)/2  + (target_width/2 - remaining_width + door.offset/2)*(i%2));
                            mesh.receiveShadow = true;
                            mesh.castShadow = true;
                            scene.add( mesh );
                        }
                        remaining_width -= door.offset + door.width;
                    }
                }
                if (remaining_width > 0) {
                    mesh = new THREE.Mesh( new THREE.BoxGeometry(remaining_width*(1-i%2)+wall_width, 50, remaining_width*(i%2)+wall_width), new THREE.MeshStandardMaterial({color: "#eeeeee"}) );
                    mesh.position.set(room.origin.x+room.size.x*(i%2)*(i-2)/2 + (target_width/2 - remaining_width/2)*(1-i%2), 25, room.origin.y+room.size.y*(1-i%2)*(i-1)/2  + (target_width/2 - remaining_width/2)*(i%2));
                    mesh.receiveShadow = true;
                    mesh.castShadow = true;
                    scene.add( mesh );
                }
            }
        }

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
}
