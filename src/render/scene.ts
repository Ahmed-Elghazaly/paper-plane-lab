/**
 * The 3-D view: the folded plane (every layer of paper), the floor and the flight path.
 *
 * Axes: the flight model uses earth axes x along the throw, y right, z down; three.js
 * uses y up. A point (x, y, z) of the earth frame is drawn at (x, -z, y).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { V3 } from '../core/vec';
import type { Sample } from '../flight/simulate';
import { bodyToEarth } from '../flight/dynamics';

export type Camera = 'chase' | 'side' | 'plane';

export interface PlaneMesh {
  pieces: { pts: V3[]; region: string; flipped: boolean }[];
  /** CG and neutral point in geometry axes (x forward, y left, z up). */
  cg: V3;
  np: V3 | null;
}

const e2t = (p: V3): THREE.Vector3 => new THREE.Vector3(p[0], -p[2], p[1]);

export class Scene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.01, 200);
  private readonly controls: OrbitControls;
  private plane = new THREE.Group();
  private planeInner = new THREE.Group();
  private markers = new THREE.Group();
  private trail: THREE.Line | null = null;
  private shadowTrail: THREE.Line | null = null;
  private samples: Sample[] = [];
  private t = 0;
  private playing = false;
  private last = 0;
  private cam: Camera = 'chase';
  onTime: (t: number, s: Sample | null) => void = () => {};
  private distanceLabels = new THREE.Group();
  private world = new THREE.Group();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.add(new THREE.HemisphereLight(0xdfeaf7, 0x8a8170, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-3, 8, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -6;
    sc.right = 6;
    sc.top = 6;
    sc.bottom = -6;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
    // floor: a mown-grass green with a 1 m grid
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0xc9d8b4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.world.add(floor);
    const grid = new THREE.GridHelper(80, 80, 0x6f8a55, 0x9fb88a);
    grid.position.set(30, 0.001, 0);
    this.world.add(grid);
    this.world.add(this.distanceLabels);
    for (let d = 0; d <= 60; d += 2) this.distanceLabels.add(label(`${d} m`, new THREE.Vector3(d, 0.01, 1.2)));
    this.scene.add(this.world);
    this.plane.add(this.planeInner);
    this.plane.add(this.markers);
    this.scene.add(this.plane);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enabled = false;
    new ResizeObserver(() => {
      this.resize();
    }).observe(canvas);
    this.resize();
    const loop = (now: number) => {
      this.frame(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private sun: THREE.DirectionalLight;

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Paper geometry in body axes (origin at the CG). */
  setPlane(m: PlaneMesh): void {
    this.planeInner.clear();
    this.markers.clear();
    const toBody = (p: V3): V3 => [p[0] - m.cg[0], -(p[1] - m.cg[1]), -(p[2] - m.cg[2])];
    const pos: number[] = [];
    const lines: number[] = [];
    for (const pc of m.pieces) {
      const pts = pc.pts.map(toBody);
      const t = pts.map((p) => e2t(p));
      for (let i = 1; i + 1 < t.length; i++) pos.push(...t[0]!.toArray(), ...t[i]!.toArray(), ...t[i + 1]!.toArray());
      for (let i = 0; i < t.length; i++) lines.push(...t[i]!.toArray(), ...t[(i + 1) % t.length]!.toArray());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const paper = new THREE.Mesh(
      g,
      new THREE.MeshLambertMaterial({
        color: 0xfbfaf6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.93,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    paper.castShadow = true;
    this.planeInner.add(paper);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.planeInner.add(
      new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8792a6, transparent: true, opacity: 0.55 })),
    );
    // markers: the balance point and the neutral point
    const ball = (color: number, at: V3, r: number) => {
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(r, 20, 12),
        new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true }),
      );
      s.position.copy(e2t(at));
      s.renderOrder = 10;
      this.markers.add(s);
    };
    ball(0xf2a600, [0, 0, 0], 0.006);
    if (m.np) ball(0x257de0, toBody(m.np), 0.006);
    this.markers.visible = this.cam === 'plane';
  }

  setFlight(samples: Sample[]): void {
    this.samples = samples;
    if (this.trail) this.world.remove(this.trail);
    if (this.shadowTrail) this.world.remove(this.shadowTrail);
    const pts = samples.map((s) => e2t(s.pos));
    const gpts = samples.map((s) => e2t([s.pos[0], s.pos[1], -0.002]));
    this.trail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x1f5fb8 }),
    );
    this.world.add(this.trail);
    this.shadowTrail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(gpts),
      new THREE.LineBasicMaterial({ color: 0x4d6b3a, transparent: true, opacity: 0.5 }),
    );
    this.world.add(this.shadowTrail);
    this.play();
  }

  play(): void {
    this.t = 0;
    this.playing = true;
    this.last = performance.now();
    this.snap = true;
  }

  private snap = true;

  get duration(): number {
    return this.samples.length ? this.samples[this.samples.length - 1]!.t : 0;
  }

  seek(fraction: number): void {
    this.t = fraction * this.duration;
    this.playing = false;
  }

  setCamera(c: Camera): void {
    this.cam = c;
    this.controls.enabled = c === 'plane';
    this.markers.visible = c === 'plane';
    this.world.visible = c !== 'plane';
    this.snap = true;
    this.scene.background = c === 'plane' ? new THREE.Color(0xe9eef4) : null;
    if (c === 'plane') {
      this.camera.position.set(-0.22, 0.2, 0.36);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    }
  }

  private sampleAt(t: number): Sample | null {
    const s = this.samples;
    if (!s.length) return null;
    if (t <= s[0]!.t) return s[0]!;
    if (t >= s[s.length - 1]!.t) return s[s.length - 1]!;
    let lo = 0;
    let hi = s.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid]!.t <= t) lo = mid;
      else hi = mid;
    }
    const a = s[lo]!;
    const b = s[hi]!;
    const f = (t - a.t) / (b.t - a.t || 1);
    const q = slerp(a.q, b.q, f);
    return {
      ...a,
      t,
      pos: [
        a.pos[0] + (b.pos[0] - a.pos[0]) * f,
        a.pos[1] + (b.pos[1] - a.pos[1]) * f,
        a.pos[2] + (b.pos[2] - a.pos[2]) * f,
      ],
      q,
      speed: a.speed + (b.speed - a.speed) * f,
      alpha: a.alpha + (b.alpha - a.alpha) * f,
    };
  }

  private frame(now: number): void {
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (this.playing) {
      this.t += dt;
      if (this.t >= this.duration + 1.2) this.playing = false;
    }
    const s = this.cam === 'plane' ? null : this.sampleAt(this.t);
    if (s) {
      // body -> earth rotation, then earth -> three
      const ex = bodyToEarth(s.q, [1, 0, 0]);
      const ey = bodyToEarth(s.q, [0, 1, 0]);
      const ez = bodyToEarth(s.q, [0, 0, 1]);
      const m = new THREE.Matrix4().makeBasis(e2t(ex), e2t(ey), e2t(ez));
      // geometry was stored as e2t(body); undo that mapping first
      const undo = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0, -1, 0),
      );
      this.plane.matrixAutoUpdate = false;
      this.plane.matrix.copy(m.multiply(undo.invert()));
      if (this.cam === 'side') this.plane.matrix.multiply(new THREE.Matrix4().makeScale(5, 5, 5));
      this.plane.matrix.setPosition(e2t(s.pos));
      this.plane.matrixWorldNeedsUpdate = true;
      const p = e2t(s.pos);
      this.sun.position.set(p.x - 3, 8, p.z + 4);
      this.sun.target.position.copy(p);
      if (this.cam === 'chase') {
        const back = e2t(bodyToEarth(s.q, [-1, 0, 0]));
        back.y = 0; // follow from behind, level, whatever the plane's pitch
        if (back.lengthSq() < 1e-6) back.set(-1, 0, 0);
        back.normalize();
        const ahead = back.clone().multiplyScalar(-0.8);
        const want = p
          .clone()
          .add(back.multiplyScalar(1.2))
          .add(new THREE.Vector3(0, 0.15, 0.4));
        want.y = Math.max(want.y, 0.12);
        if (this.snap) this.camera.position.copy(want);
        else this.camera.position.lerp(want, 0.12);
        this.snap = false;
        this.camera.lookAt(p.clone().add(ahead));
      } else if (this.cam === 'side') {
        const span = Math.max(...this.samples.map((x) => x.pos[0]), 4);
        const cx = span / 2;
        this.camera.position.set(cx, 1.3, span * 0.95 + 2);
        this.camera.lookAt(cx, 1, 0);
      }
      this.onTime(this.t, s);
    } else if (this.cam === 'plane') {
      this.plane.matrixAutoUpdate = true;
      this.plane.position.set(0, 0, 0);
      this.plane.rotation.set(0, 0, 0);
      this.plane.updateMatrix();
      this.controls.update();
      this.onTime(this.t, null);
    }
    this.renderer.render(this.scene, this.camera);
  }
}

function slerp(a: number[], b: number[], t: number): number[] {
  let d = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!;
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  if (d > 0.9995) {
    const r = a.map((v, i) => v + (bb[i]! - v) * t);
    const n = Math.hypot(...r);
    return r.map((v) => v / n);
  }
  const th = Math.acos(d);
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return a.map((v, i) => v * wa + bb[i]! * wb);
}

function label(text: string, at: THREE.Vector3): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 48;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.roundRect(8, 6, 112, 36, 10);
  g.fill();
  g.fillStyle = '#334155';
  g.font = '600 24px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 25);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: true }));
  sp.position.copy(at);
  sp.scale.set(0.32, 0.12, 1);
  return sp;
}
