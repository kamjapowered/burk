// model_load.ts: a .glb's or .fbx's bytes as a three.js object and its
// clips, and the release of what it holds. part of the viewer3d.js bundle
// (decisions/0031). the page's policy refuses blob: and data: urls, which
// both loaders make of embedded images, so those are decoded here from their
// bytes with createImageBitmap.
import { Line, LoadingManager, Mesh, Points, SkinnedMesh, Texture, TextureLoader, type AnimationClip, type Object3D } from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader, type GLTFParser } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface Model {
  object: Object3D;
  clips: AnimationClip[];
}

export function loadModel(data: ArrayBuffer, format: "glb" | "fbx"): Promise<Model> {
  return format === "glb" ? loadGLB(data) : loadFBX(data);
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
    object = new FBXLoader(manager).parse(data, "");
  } finally {
    URL.createObjectURL = create;
    for (const url of images.blobs.keys()) URL.revokeObjectURL(url);
  }
  await Promise.all(images.pending);
  dropTextures(object, images.failed);
  return { object, clips: object.animations };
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
