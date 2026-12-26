// model_load.ts: a .glb's, .fbx's or .obj's bytes as a three.js object and its
// clips, and the release of what it holds. part of the viewer3d.js bundle
// (decisions/0031). the page's policy refuses blob: and data: urls, which
// the .glb and .fbx loaders make of embedded images, so those are decoded here from their
// bytes with createImageBitmap.
import {
  DoubleSide, Line, LineBasicMaterial, LoadingManager, Mesh, MeshStandardMaterial, Points, PointsMaterial, SkinnedMesh, Texture, TextureLoader,
  type AnimationClip, type Material, type Object3D,
} from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader, type GLTFParser } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";

// ModelFormat is a file viewer3d.js draws.
export type ModelFormat = "glb" | "fbx" | "obj";

// NEUTRAL is the colour of what a file gives none: a mid grey stands out on
// a dark page and a light one.
export const NEUTRAL = 0xa3abb5;

export interface Model {
  object: Object3D;
  clips: AnimationClip[];
}

export async function loadModel(data: ArrayBuffer, format: ModelFormat): Promise<Model> {
  switch (format) {
    case "glb":
      return loadGLB(data);
    case "fbx":
      return loadFBX(data);
    case "obj":
      return loadOBJ(data);
  }
}

async function textureOf(blob: Blob): Promise<Texture> {
  const texture = new Texture(await createImageBitmap(blob));
  texture.needsUpdate = true;
  return texture;
}

// embeddedImages has the parser read an image held in a buffer view or a
// data: uri from its bytes: isKTX2Loader is the parser's way to hand a
// loader a buffer view's bytes, load is given a uri.
function embeddedImages(parser: GLTFParser) {
  const decoder = {
    isKTX2Loader: true,
    parse(bytes: ArrayBuffer, done: (t: Texture) => void, failed: (e: unknown) => void): void {
      textureOf(new Blob([bytes])).then(done, failed);
    },
    load(url: string, done: (t: Texture) => void, _: unknown, failed: (e: unknown) => void): void {
      new Promise<Blob>((resolve) => resolve(blobOfData(url))).then(textureOf).then(done, failed);
    },
  };
  const load = parser.loadImageSource;
  parser.loadImageSource = (index, loader) => {
    const images = (parser.json as { images: { bufferView?: number; uri?: string }[] }).images;
    const image = images[index];
    const own = "isKTX2Loader" in loader || (image?.bufferView === undefined && !image?.uri?.startsWith("data:"));
    return load.call(parser, index, own ? loader : (decoder as unknown as typeof loader));
  };
  return { name: "burk_embedded_images" };
}

async function loadGLB(data: ArrayBuffer): Promise<Model> {
  const gltf = await new GLTFLoader().register(embeddedImages).parseAsync(data, "");
  return { object: gltf.scene, clips: gltf.animations };
}

function blobOfData(url: string): Blob {
  const comma = url.indexOf(",");
  const bytes = Uint8Array.from(atob(url.slice(comma + 1)), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: url.slice("data:".length, comma).split(";")[0] });
}

// FBXImages stands in for the fbx parser's TextureLoader: it answers a
// texture at once and fills it from the embedded bytes. a texture that
// names a file outside the model stays empty and is in failed.
class FBXImages extends TextureLoader {
  readonly blobs = new Map<string, Blob>();
  readonly pending: Promise<void>[] = [];
  readonly failed = new Set<Texture>();

  override load(url: string): Texture<HTMLImageElement> {
    const texture = new Texture<HTMLImageElement>();
    const blob = url.startsWith("data:") ? blobOfData(url) : this.blobs.get(url);
    if (blob === undefined) this.failed.add(texture);
    else {
      // an ImageBitmap ignores flipY, so it is flipped as it is decoded.
      this.pending.push(createImageBitmap(blob, { imageOrientation: "flipY" }).then(
        (bitmap) => {
          (texture as Texture).image = bitmap;
          texture.needsUpdate = true;
        },
        () => void this.failed.add(texture),
      ));
    }
    return texture;
  }
}

const FBX_MAGIC = "Kaydara FBX Binary  \0\x1a\0";
// FBX_OLDEST is the oldest version FBXLoader reads.
const FBX_OLDEST = 6400;
// FOOTER is a binary .fbx's shortest footer, FOOTER_MAX the longest that
// FBXLoader takes for one.
const FOOTER = 160;
const FOOTER_MAX = 176;

// trimFooter cuts a binary .fbx's footer down to FOOTER when it is over
// FOOTER_MAX: FBXLoader tells the end of the records by the bytes left, and
// would read a longer footer (mixamo ends some with a newline) as a record.
// the end is where the format puts it, at the record whose header is all
// zeros. a file that is not binary .fbx, or is broken before that record, is
// returned as it is.
export function trimFooter(data: ArrayBuffer): ArrayBuffer {
  const view = new DataView(data);
  if (data.byteLength < 27 || !Array.from(FBX_MAGIC).every((c, i) => view.getUint8(i) === c.charCodeAt(0))) return data;
  const version = view.getUint32(23, true);
  if (version < FBX_OLDEST) return data;
  // a record's header is where it ends, how many properties it has, their
  // length, 8 bytes each from 7.5 on, and its name's length, one byte.
  const width = version >= 7500 ? 8 : 4;
  const head = 3 * width + 1;
  const field = (at: number) => (width === 8 ? Number(view.getBigUint64(at, true)) : view.getUint32(at, true));
  for (let at = 27; at + head <= data.byteLength; ) {
    const [next, count, size, name] = [field(at), field(at + width), field(at + 2 * width), view.getUint8(at + 3 * width)];
    const end = at + head;
    if (next === 0) {
      if (count !== 0 || size !== 0 || name !== 0) return data;
      return data.byteLength - end > FOOTER_MAX ? data.slice(0, end + FOOTER) : data;
    }
    if (end + name + size > next || next > data.byteLength) return data;
    at = next;
  }
  return data;
}

async function loadFBX(data: ArrayBuffer): Promise<Model> {
  const manager = new LoadingManager();
  const images = new FBXImages(manager);
  manager.addHandler(/\.(png|jpe?g|gif|bmp|webp|tga|tiff?|dds|psd)$/i, images);
  // the parser makes a binary file's images into object urls: their blobs
  // are kept as it does, while it parses, which it does synchronously.
  const create = URL.createObjectURL;
  URL.createObjectURL = (blob: Blob) => {
    const url = create.call(URL, blob);
    images.blobs.set(url, blob);
    return url;
  };
  let object: Object3D;
  try {
    object = new FBXLoader(manager).parse(trimFooter(data), "");
  } finally {
    URL.createObjectURL = create;
    for (const url of images.blobs.keys()) URL.revokeObjectURL(url);
  }
  await Promise.all(images.pending);
  dropTextures(object, images.failed);
  return { object, clips: object.animations };
}

// neutral stands in for a material of an .obj, whose .mtl is not read. both
// sides are drawn: an .obj does not say which way its faces turn.
function neutral(material: Material): Material {
  const { name, vertexColors } = material;
  const color = vertexColors ? 0xffffff : NEUTRAL;
  if (material instanceof LineBasicMaterial) return new LineBasicMaterial({ name, vertexColors, color });
  if (material instanceof PointsMaterial) return new PointsMaterial({ name, vertexColors, color, size: 3, sizeAttenuation: false });
  const flatShading = "flatShading" in material && material.flatShading === true;
  return new MeshStandardMaterial({ name, vertexColors, color, flatShading, roughness: 0.75, metalness: 0, side: DoubleSide });
}

const finite = (values: ArrayLike<number>) => Array.prototype.every.call(values, Number.isFinite);

function loadOBJ(data: ArrayBuffer): Model {
  const object = new OBJLoader().parse(new TextDecoder().decode(data));
  if (!drawable(object)) throw new Error("the .obj holds no vertices");
  const made = new Map<Material, Material>();
  const standIn = (material: Material): Material => {
    const kept = made.get(material) ?? neutral(material);
    made.set(material, kept);
    return kept;
  };
  object.traverse((o) => {
    if (!(o instanceof Mesh || o instanceof Line || o instanceof Points)) return;
    o.material = Array.isArray(o.material) ? o.material.map(standIn) : standIn(o.material);
    // the loader gives a face's missing vertex no number, and nothing would frame it.
    if (!finite(o.geometry.getAttribute("position").array)) throw new Error("the .obj has a vertex that is missing or not a number");
    if (!(o instanceof Mesh)) return;
    const normal = o.geometry.getAttribute("normal");
    if (normal === undefined || !finite(normal.array)) {
      o.geometry.deleteAttribute("normal");
      o.geometry.computeVertexNormals();
    }
  });
  return { object, clips: [] };
}

// dropTextures takes textures off object's materials: an empty one draws black.
function dropTextures(object: Object3D, textures: Set<Texture>): void {
  object.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const material of [o.material].flat()) {
      for (const [name, value] of Object.entries(material)) {
        if (value instanceof Texture && textures.has(value)) Reflect.set(material, name, null);
      }
    }
  });
}

// drawable says whether object has anything a renderer would show.
export function drawable(object: Object3D): boolean {
  let found = false;
  object.traverse((o) => {
    found ||= o instanceof Mesh || o instanceof Line || o instanceof Points;
  });
  return found;
}

// free releases what object holds on the graphics card and its bitmaps.
export function free(object: Object3D): void {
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
