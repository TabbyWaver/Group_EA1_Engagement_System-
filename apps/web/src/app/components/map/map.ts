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

    private init() {
        const scale = {x: 0.9, y: 0.8}

        //init
        let camera, scene, renderer, controls;
        const canvas = this.canvas().nativeElement;

        canvas.style.marginLeft = 50-50*scale.x + "vw";
        canvas.style.width = 100*scale.x + '%';

        camera = new THREE.PerspectiveCamera( 60, window.innerWidth*scale.x / (window.innerHeight*scale.y), 1, 1000 );
        camera.position.set( 0, 650, -200 );

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x272727);

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);// maybe change with scale.x and .y
        renderer.setSize( window.innerWidth*scale.x, window.innerHeight*scale.y );

        // helpers
        const size = 1000;
        const divisions = 10;
        const gridHelper = new THREE.GridHelper( size, divisions );
        scene.add( gridHelper );

        const axesHelper = new THREE.AxesHelper( 50 );
        scene.add( axesHelper );

        //controls
        controls = new MapControls( camera, renderer.domElement );

        controls.enableDamping = true; // an animation loop is required when either damping or auto-rotation are enabled
        controls.dampingFactor = 0.05;

        controls.screenSpacePanning = false;

        controls.minDistance = 100;
        controls.maxDistance = 700;

        controls.maxPolarAngle = Math.PI / 2;

        // building

        const wall_width = 10;
        const walls = [
            //{type: "wall", origin: {x:-400, y:0}, length: 600, angle: Math.PI/2},
            //{type: "wall", origin: {x:400, y:0}, length: 600, angle: Math.PI/2},
            {type: "wall", origin: {x:325, y:300}, length: 800, angle: 0},

            {type: "wall", origin: {x:0, y:-225}, length: 150, angle: Math.PI/2},
            {type: "wall", origin: {x:150, y:-225}, length: 150, angle: Math.PI/2},
            {type: "wall", origin: {x:250, y:-225}, length: 150, angle: Math.PI/2},
            {type: "wall", origin: {x:-200, y:-225}, length: 150, angle: Math.PI/2},
            {type: "wall", origin: {x:-350, y:-225}, length: 150, angle: Math.PI/2},
            {type: "wall", origin: {x:-550, y:-225}, length: 150, angle: Math.PI/2},
            {type: "wall", origin: {x:650, y:-200}, length: 200, angle: Math.PI/2},

            {type: "wall", origin: {x:325, y:-300}, length: 650, angle: 0},
            {type: "wall", origin: {x:-325, y:-300}, length: 450, angle: 0},

            {type: "wall", origin: {x:0, y:300}, length: 800, angle: 0},
            {type: "floor", origin: {x:-50, y:-225}, size: {x:100, y:150}, color: "#dd6f25"},
            {type: "floor", origin: {x:-50, y:-125}, size: {x:600, y:50}, color: "#dd6f25"},
            {type: "floor", origin: {x:-150, y:-225}, size: {x:100, y:150}, color: "#dd2525"},
            {type: "floor", origin: {x:75, y:-225}, size: {x:150, y:150}, color: "#dd2525"},
            {type: "floor", origin: {x:-450, y:-200}, size: {x:200, y:200}, color: "#dd2525"},
            {type: "floor", origin: {x:450, y:-200}, size: {x:400, y:200}, color: "#dd2525"},
            {type: "floor", origin: {x:0, y:100}, size: {x:800, y:400}, color: "#25dd78"},
            {type: "floor", origin: {x:-275, y:-225}, size: {x:150, y:150}, color: "#2528dd"},
            {type: "floor", origin: {x:200, y:-225}, size: {x:100, y:150}, color: "#256fdd"},
            //{type: "wall", origin: {x:-100, y:-0}, length: 200, angle: Math.PI/2},
            //{type: "wall", origin: {x:-100, y:-230}, length: 140, angle: Math.PI/2},
            //{type: "wall", origin: {x:-100, y:230}, length: 140, angle: Math.PI/2},
        ];

        for (const wall of walls) {
            let mesh;
            switch (wall.type) {
                case "wall":
                    if (wall.length) {
                        mesh = new THREE.Mesh( new THREE.BoxGeometry(wall.length+wall_width, 50, wall_width), new THREE.MeshStandardMaterial({color: "#eeeeee"}) );
                        scene.add( mesh );
                        mesh.position.set(wall.origin.x, 25, wall.origin.y);
                        mesh.rotation.y = wall.angle;
                    }
                    break;
                case "floor":
                    if (wall.size) {
                        mesh = new THREE.Mesh( new THREE.PlaneGeometry( wall.size.x, wall.size.y ), new THREE.MeshStandardMaterial({color: wall.color}) );
                        scene.add( mesh );
                        mesh.position.set(wall.origin.x, 0, wall.origin.y);
                        mesh.rotation.x = -Math.PI/2;
                    }
                    break;
            }
        }

        // lights
        const dirLight1 = new THREE.DirectionalLight( 0xffffff, 3 );
        dirLight1.position.set( 1, 1, 1 );
        scene.add( dirLight1 );

        const dirLight2 = new THREE.DirectionalLight( 0x002288, 3 );
        dirLight2.position.set( - 1, - 1, - 1 );
        scene.add( dirLight2 );

        const ambientLight = new THREE.AmbientLight( 0x555555 );
        scene.add( ambientLight );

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
        });

        //gui
        const gui = new GUI();
        gui.add( controls, 'zoomToCursor' );
        gui.add( controls, 'screenSpacePanning' );
    }
}
