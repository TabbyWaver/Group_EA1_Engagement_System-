import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, viewChild } from '@angular/core';
import * as THREE from 'three';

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
        let camera, scene, renderer;
        let cube;
        const canvas = this.canvas().nativeElement;

        camera = new THREE.PerspectiveCamera( 70, window.innerWidth / window.innerHeight, 0.1, 100 );
        camera.position.z = 2;

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x272727);

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize( window.innerWidth, window.innerHeight );

        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshStandardMaterial({ color: 0x4f8cff });
        cube = new THREE.Mesh( geometry, material );
        scene.add( cube );

        // animate
        renderer.setAnimationLoop(time => {
            cube.rotation.x = time / 2000;
            cube.rotation.y = time / 1000;
            renderer.render(scene, camera);
        });

        // resize
        const resize = () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize( window.innerWidth, window.innerHeight );
        };
        const observer = new ResizeObserver(resize);
        observer.observe(canvas);
        resize();

        // Free GPU resources when the component is removed (e.g. navigating away)
        this.destroyRef.onDestroy(() => {
            renderer.setAnimationLoop(null);
            observer.disconnect();
            geometry.dispose();
            material.dispose();
            renderer.dispose();
        });
    }
}
