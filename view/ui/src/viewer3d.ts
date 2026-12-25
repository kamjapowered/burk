// viewer3d.ts: the entry of the viewer3d.js bundle (decisions/0031): a model
// drawn into an element with an orbit camera and its clips played, or drawn
// once as its thumbnail (decisions/0032). only
// this bundle imports three.js; app.js loads it when a model is opened.
import {
  AnimationMixer, Box3, DirectionalLight, HemisphereLight, Line, LoopOnce, LoopRepeat, Mesh, PerspectiveCamera, Points, Scene, SkinnedMesh,
  Sphere, Texture, Timer, Vector3, WebGLRenderer, type AnimationAction, type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadModel } from "./model_load";

// ModelScene is a model on screen, its first clip playing over and over.
// clips are its clips' names, none for a static one.
export interface ModelScene {
  readonly clips: string[];
  readonly playing: boolean;
  toggle(): void; // plays or pauses; a clip that ended starts over
  select(clip: number): void;
  loop(on: boolean): void; // whether a clip starts over at its end
  dispose(): void;
}

const FOV = 40;
// MARGIN is the room left around the model's bounding sphere.
const MARGIN = 1.15;

// frame puts camera at a 3/4 view of the whole of object and returns the
// point it is to look at.
function frame(object: Object3D, camera: PerspectiveCamera): Vector3 {
  object.updateMatrixWorld(true);
  const sphere = new Box3().setFromObject(object).getBoundingSphere(new Sphere());
  const radius = sphere.radius > 0 ? sphere.radius : 1;
  const narrow = Math.min(1, camera.aspect);
  const distance = (radius * MARGIN) / Math.sin(Math.atan(Math.tan((FOV * Math.PI) / 360) * narrow));
  camera.near = distance / 100;
  camera.far = distance * 100;
  camera.position.copy(new Vector3(1, 0.7, 1.4).setLength(distance).add(sphere.center));
  camera.updateProjectionMatrix();
  return sphere.center;
}

// lit is a scene of object, and its camera.
function lit(object: Object3D): { scene: Scene; camera: PerspectiveCamera } {
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1);
  // the key light rides the camera, so the side looked at is always lit.
  const key = new DirectionalLight(0xffffff, 1.8);
  key.position.set(0.5, 1, 1);
  camera.add(key);
  scene.add(camera, new HemisphereLight(0xffffff, 0x555555, 1.8), object);
  return { scene, camera };
}

// free releases what object holds on the graphics card and its bitmaps.
function free(object: Object3D): void {
  object.traverse((o) => {
    if (o instanceof SkinnedMesh) o.skeleton.dispose();
    if (!(o instanceof Mesh || o instanceof Line || o instanceof Points)) return;
    o.geometry.dispose();
    for (const material of [o.material].flat()) {
      for (const value of Object.values(material)) {
        if (!(value instanceof Texture)) continue;
        value.dispose();
        if (value.image instanceof ImageBitmap) value.image.close();
      }
      material.dispose();
    }
  });
}

// drawable says whether object has anything a thumbnail would show.
function drawable(object: Object3D): boolean {
  let found = false;
  object.traverse((o) => {
    found ||= o instanceof Mesh || o instanceof Line || o instanceof Points;
  });
  return found;
}

// pngOf is canvas as it is now: read before the browser clears it.
function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((png) => (png === null ? reject(new Error("the canvas gave no png")) : resolve(png)), "image/png");
  });
}

// squareOf is the middle square of canvas at a thumbnail's size: frame() fits
// the whole model in it, whatever the canvas's shape.
function squareOf(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const side = Math.min(canvas.width, canvas.height);
  const square = document.createElement("canvas");
  [square.width, square.height] = [SHOT, SHOT];
  square.getContext("2d")!.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, SHOT, SHOT);
  return square;
}

// openScene draws the model of data into stage; ended is called when a clip
// that does not loop stops at its end. it rejects on a model that does not load; aborted, it makes no context. a
// frame that does not draw ends the scene, disposed, and is told to failed.
// shot, when given, gets a thumbnail of the first frame drawn.
export async function openScene(
  stage: HTMLElement,
  data: ArrayBuffer,
  format: "glb" | "fbx",
  signal: AbortSignal,
  ended: () => void,
  failed: (e: unknown) => void,
  shot?: (png: Blob) => void,
): Promise<ModelScene> {
  const { object, clips } = await loadModel(data, format);
  if (signal.aborted) {
    free(object);
    signal.throwIfAborted();
  }
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  stage.append(renderer.domElement);
  const { scene, camera } = lit(object);
  const controls = new OrbitControls(camera, renderer.domElement);
  const resize = () => {
    const [width, height] = [stage.clientWidth, stage.clientHeight];
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  const mixer = new AnimationMixer(object);
  let action: AnimationAction | null = null;
  let playing = clips.length > 0;
  let looping = true;
  // turn makes the clip loop or not; its last pose is held at its end.
  const turn = () => {
    if (action === null) return;
    action.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1);
    action.clampWhenFinished = true;
  };
  const select = (i: number) => {
    mixer.stopAllAction();
    action = mixer.clipAction(clips[i]!).reset();
    turn();
    action.play();
    mixer.update(0);
  };
  mixer.addEventListener("finished", () => {
    playing = false;
    ended();
  });
  if (clips.length > 0) select(0);
  controls.target.copy(frame(object, camera));
  controls.update();

  const timer = new Timer();
  let request = 0;
  let unshot = shot !== undefined && drawable(object);
  const dispose = () => {
    cancelAnimationFrame(request);
    observer.disconnect();
    controls.dispose();
    mixer.stopAllAction();
    mixer.uncacheRoot(object);
    free(object);
    renderer.dispose();
    // a browser keeps only so many contexts: this one is given back now.
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
  const tick = () => {
    request = requestAnimationFrame(tick);
    try {
      timer.update();
      if (playing) mixer.update(timer.getDelta());
      renderer.render(scene, camera);
      if (unshot && stage.clientWidth > 0 && stage.clientHeight > 0) {
        unshot = false;
        // a png the canvas does not give leaves the thumbnail to the grid.
        pngOf(squareOf(renderer.domElement)).then(shot, () => undefined);
      }
    } catch (e) {
      dispose();
      failed(e);
    }
  };
  request = requestAnimationFrame(tick);

  return {
    clips: clips.map((c, i) => c.name || `clip ${i + 1}`),
    get playing() {
      return playing;
    },
    toggle() {
      playing = !playing;
      // a clip that ended is paused at its last pose.
      if (playing && action?.paused === true) action.reset().play();
    },
    select,
    loop(on) {
      looping = on;
      turn();
    },
    dispose,
  };
}

// SHOT is a thumbnail's side, in pixels.
const SHOT = 256;

// shooter draws every thumbnail: a browser keeps only so many contexts.
let shooter: WebGLRenderer | null = null;

function shooterOf(): WebGLRenderer {
  if (shooter !== null && !shooter.getContext().isContextLost()) return shooter;
  shooter?.dispose();
  shooter = new WebGLRenderer({ antialias: true, alpha: true });
  shooter.setSize(SHOT, SHOT, false);
  return shooter;
}

// snapshot is a png of the model of data, at the first frame of its first
// clip. it rejects on a model that does not load or has nothing to draw.
export async function snapshot(data: ArrayBuffer, format: "glb" | "fbx"): Promise<Blob> {
  const { object, clips } = await loadModel(data, format);
  try {
    if (!drawable(object)) throw new Error("the model has nothing to draw");
    if (clips.length > 0) {
      const mixer = new AnimationMixer(object);
      mixer.clipAction(clips[0]!).play();
      mixer.update(0);
    }
    const { scene, camera } = lit(object);
    camera.lookAt(frame(object, camera));
    const renderer = shooterOf();
    renderer.render(scene, camera);
    return await pngOf(renderer.domElement);
  } finally {
    free(object);
  }
}
