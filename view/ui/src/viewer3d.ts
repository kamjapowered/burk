// viewer3d.ts: the entry of the viewer3d.js bundle (decisions/0031): a model
// drawn into an element with an orbit camera and its clips played, or drawn
// once as its thumbnail (decisions/0032). only
// this bundle imports three.js; app.js loads it when a model is opened.
import {
  AnimationMixer, Box3, DirectionalLight, HemisphereLight, Line, Mesh, PerspectiveCamera, Points, Scene, SkinnedMesh,
  Sphere, Texture, Timer, Vector3, WebGLRenderer, type AnimationAction, type Object3D,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadModel } from "./model_load";

// ModelScene is a model on screen. clips is empty for a static one.
export interface ModelScene {
  readonly clips: { name: string; seconds: number }[];
  readonly playing: boolean;
  readonly time: number; // seconds into the clip
  readonly seconds: number; // the clip's length
  toggle(): void;
  select(clip: number): void;
  seek(share: number): void;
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
    if (!(o instanceof Mesh)) return;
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

// openScene draws the model of data into stage, calling drawn every frame.
// it rejects on a model that does not load; aborted, it makes no context. a
// frame that does not draw ends the scene, disposed, and is told to failed.
export async function openScene(
  stage: HTMLElement,
  data: ArrayBuffer,
  format: "glb" | "fbx",
  signal: AbortSignal,
  drawn: () => void,
  failed: (e: unknown) => void,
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
  const select = (i: number) => {
    mixer.stopAllAction();
    action = mixer.clipAction(clips[i]!);
    action.play();
    mixer.update(0);
  };
  if (clips.length > 0) select(0);
  controls.target.copy(frame(object, camera));
  controls.update();

  const timer = new Timer();
  let request = 0;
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
      drawn();
    } catch (e) {
      dispose();
      failed(e);
    }
  };
  request = requestAnimationFrame(tick);

  return {
    clips: clips.map((c, i) => ({ name: c.name || `clip ${i + 1}`, seconds: c.duration })),
    get playing() {
      return playing;
    },
    get time() {
      return action?.time ?? 0;
    },
    get seconds() {
      return action?.getClip().duration ?? 0;
    },
    toggle() {
      playing = !playing;
    },
    select,
    seek(share) {
      if (action === null) return;
      // the clip's very end wraps to its start.
      action.time = Math.min(0.999, Math.max(0, share)) * action.getClip().duration;
      mixer.update(0);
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
    let drawable = false;
    object.traverse((o) => {
      drawable ||= o instanceof Mesh || o instanceof Line || o instanceof Points;
    });
    if (!drawable) throw new Error("the model has nothing to draw");
    if (clips.length > 0) {
      const mixer = new AnimationMixer(object);
      mixer.clipAction(clips[0]!).play();
      mixer.update(0);
    }
    const { scene, camera } = lit(object);
    camera.lookAt(frame(object, camera));
    const renderer = shooterOf();
    renderer.render(scene, camera);
    // toBlob reads the canvas as it is now, before the browser clears it.
    return await new Promise<Blob>((resolve, reject) => {
      renderer.domElement.toBlob((png) => (png === null ? reject(new Error("the canvas gave no png")) : resolve(png)), "image/png");
    });
  } finally {
    free(object);
  }
}
