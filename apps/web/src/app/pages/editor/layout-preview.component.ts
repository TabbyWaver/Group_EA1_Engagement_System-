import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LayoutJson, Point, boundsOf, parsePath, sampleSegment, segments } from './path-utils';


@Component({
  selector: 'app-layout-preview',
  standalone: true,
  template: `<div #host class="host"></div>`,
  styles: [
    `
      :host { display: block; }
      .host { width: 100%; height: 100%; min-height: 220px; border-radius: 6px; overflow: hidden; }
    `,
  ],
})
export class LayoutPreviewComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() layout: LayoutJson = {};
  @Input() floorKey: string | null = null;
  @Input() highlightRoom: string | null = null;
  @Input() wallHeight = 40;
  @Input() wallThickness = 6;

  @ViewChild('host', { static: true }) hostRef!: ElementRef<HTMLDivElement>;

  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 1, 10000);
  private controls?: OrbitControls;
  private walls = new THREE.Group();
  private floorMesh?: THREE.Mesh;
  private frame = 0;
  private rebuildQueued = false;
  private framedKey: string | null | undefined;
  private resizeObserver?: ResizeObserver;

  private wallMat = new THREE.MeshStandardMaterial({ color: 0xdedede, roughness: 0.85 });
  private highlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x5a0b33, emissiveIntensity: 0.25, roughness: 0.7 });
  private floorMat = new THREE.MeshStandardMaterial({ color: 0xe8358d, roughness: 0.95 });

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => this.init());
  }

  ngOnChanges(): void {
    this.queueRebuild();
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    this.controls?.dispose();
    this.clearWalls();
    this.floorMesh?.geometry.dispose();
    [this.wallMat, this.highlightMat, this.floorMat].forEach((m) => m.dispose());
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }

  private init(): void {
    const host = this.hostRef.nativeElement;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene.background = new THREE.Color(0xf4f5f3);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-250, 500, -300);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -600;
    sc.right = sc.top = 600;
    sc.far = 2000;
    this.scene.add(sun);
    this.scene.add(this.walls);

    this.camera.position.set(0, 520, 520);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2.1;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.rebuild();

    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      this.controls?.update();
      renderer.render(this.scene, this.camera);
    };
    loop();
  }

  private resize(): void {
    const host = this.hostRef.nativeElement;
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    this.renderer?.setSize(w, h, false);
    this.renderer!.domElement.style.width = '100%';
    this.renderer!.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

 
  private queueRebuild(): void {
    if (this.rebuildQueued || !this.renderer) return;
    this.rebuildQueued = true;
    this.zone.runOutsideAngular(() =>
      requestAnimationFrame(() => {
        this.rebuildQueued = false;
        this.rebuild();
      })
    );
  }

  private clearWalls(): void {
    for (const child of [...this.walls.children]) {
      (child as THREE.Mesh).geometry?.dispose();
      this.walls.remove(child);
    }
  }

  private rebuild(): void {
    if (!this.renderer) return;
    this.clearWalls();

    const rooms = (this.floorKey && this.layout[this.floorKey]) || [];
    const all: Point[] = [];

    for (const room of rooms) {
      let cmds;
      try {
        cmds = parsePath(room.svgpath);
      } catch {
        continue; // invalid while typing – skip this room
      }
      const mat = room.name === this.highlightRoom ? this.highlightMat : this.wallMat;
      for (const seg of segments(cmds)) {
        const pts = sampleSegment(seg, 20);
        all.push(...pts);
        // Straight walls get extended by half their thickness so corners close up.
        const extend = seg.kind === 'L' ? this.wallThickness / 2 : 0.5;
        for (let i = 1; i < pts.length; i++) this.addWall(pts[i - 1], pts[i], extend, mat);
      }
    }

    this.updateFloor(all);
  }

  private addWall(a: Point, b: Point, extend: number, mat: THREE.Material): void {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return;
    const geo = new THREE.BoxGeometry(len + extend * 2, this.wallHeight, this.wallThickness);
    const mesh = new THREE.Mesh(geo, mat);
    // SVG (x, y) maps to three.js (x, z); y is up.
    mesh.position.set((a[0] + b[0]) / 2, this.wallHeight / 2, (a[1] + b[1]) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.walls.add(mesh);
  }

  private updateFloor(points: Point[]): void {
    if (this.floorMesh) {
      this.scene.remove(this.floorMesh);
      this.floorMesh.geometry.dispose();
      this.floorMesh = undefined;
    }
    const b = boundsOf(points);
    if (!b) return;
    const w = b.maxX - b.minX;
    const d = b.maxY - b.minY;
    const geo = new THREE.PlaneGeometry(Math.max(w, 1), Math.max(d, 1));
    this.floorMesh = new THREE.Mesh(geo, this.floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(b.minX + w / 2, 0, b.minY + d / 2);
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    // Re-frame the camera only when switching floors, not on every edit.
    if (this.framedKey !== this.floorKey) {
      this.framedKey = this.floorKey;
      const cx = b.minX + w / 2;
      const cz = b.minY + d / 2;
      const r = Math.max(w, d);
      this.controls?.target.set(cx, 0, cz);
      this.camera.position.set(cx - r * 0.15, r * 0.95, cz + r * 0.9);
    }
  }
}
