// viewer3d_fixtures.ts: the synthetic models viewer3d.test.ts writes into a
// served root, a folder pack models3d/: binary gltf, ascii fbx and obj built here,
// never a file from a real pack. a model is a 2 × 1 × 0.5 box, so an orbit
// or a turn changes its outline, or a person's bones with no mesh at all.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

// Clip is an animation that turns the box, or the bones' TURNED, a quarter
// turn about axis over seconds, so two moments of it never look alike.
export interface Clip {
  name: string;
  seconds: number;
  axis: "y" | "z";
}

export const IDLE: Clip = { name: "Idle", seconds: 2, axis: "z" };
export const WALK: Clip = { name: "Walk", seconds: 4, axis: "y" };

// JOINTS are a standing person's bones, arms out: each one's name, its
// parent's index and its place from there, in metres.
const JOINTS: [string, number, number, number, number][] = [
  ["Hips", -1, 0, 1, 0], ["Spine", 0, 0, 0.12, 0], ["Spine1", 1, 0, 0.14, 0], ["Neck", 2, 0, 0.24, 0], ["Head", 3, 0, 0.1, 0.02],
  ["LeftShoulder", 2, 0.06, 0.18, 0], ["LeftArm", 5, 0.12, 0, 0], ["LeftForeArm", 6, 0.28, 0, 0], ["LeftHand", 7, 0.27, 0, 0],
  ["RightShoulder", 2, -0.06, 0.18, 0], ["RightArm", 9, -0.12, 0, 0], ["RightForeArm", 10, -0.28, 0, 0], ["RightHand", 11, -0.27, 0, 0],
  ["LeftUpLeg", 0, 0.09, -0.06, 0], ["LeftLeg", 13, 0, -0.43, 0], ["LeftFoot", 14, 0, -0.42, 0],
  ["RightUpLeg", 0, -0.09, -0.06, 0], ["RightLeg", 16, 0, -0.43, 0], ["RightFoot", 17, 0, -0.42, 0],
];

// TURNED are the joints a clip turns: both arms, from the shoulder.
const TURNED = [6, 10];

const HALF = [1, 0.5, 0.25];

// FACES are a box's six faces: the normal's axis and sign, the two others.
const FACES: [number, number, number, number][] = [
  [0, 1, 2, 1], [0, -1, 1, 2], [1, 1, 0, 2], [1, -1, 2, 0], [2, 1, 1, 0], [2, -1, 0, 1],
];

interface Box {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

// box is the box scaled by size and moved to center, 4 vertices a face.
function box(size: number, center: number): Box {
  const out: Box = { positions: [], normals: [], uvs: [], indices: [] };
  FACES.forEach(([axis, sign, u, v], face) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0];
      p[axis] = sign * HALF[axis];
      p[u] = a * HALF[u];
      p[v] = b * HALF[v];
      out.positions.push(...p.map((c) => c * size + center));
      out.normals.push(...[0, 1, 2].map((i) => (i === axis ? sign : 0)));
      out.uvs.push((a + 1) / 2, (b + 1) / 2);
    }
    const first = face * 4;
    out.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  return out;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

// redPNG is an 8 × 8 png of pure red.
function redPNG(): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(8, 0);
  head.writeUInt32BE(8, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = [0, ...Array.from({ length: 8 }, () => [255, 0, 0]).flat()];
  const pixels = Buffer.from(Array.from({ length: 8 }, () => row).flat());
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", head), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]);
}

function quaternion(axis: "y" | "z", angle: number): number[] {
  const s = Math.sin(angle / 2);
  return [0, axis === "y" ? s : 0, axis === "z" ? s : 0, Math.cos(angle / 2)];
}

export interface GLBOptions {
  clips?: Clip[];
  texture?: boolean; // an embedded red png, in a buffer view, as most glb carry theirs
  size?: number; // the box's scale
  center?: number; // where it sits, on every axis
  // no box but JOINTS: a skin's joints, which load as bones, or bare nodes.
  rig?: "skin" | "nodes";
  speck?: boolean; // beside the rig, a mesh of one triangle a thousandth of a metre wide
}

// glb is a binary gltf 2.0 of the box, or of the bones alone.
export function glb(opts: GLBOptions = {}): Buffer {
  const mesh = box(opts.size ?? 1, opts.center ?? 0);
  const views: { buffer: 0; byteOffset: number; byteLength: number }[] = [];
  const accessors: Record<string, unknown>[] = [];
  const parts: Buffer[] = [];
  let length = 0;
  const view = (data: Buffer): number => {
    views.push({ buffer: 0, byteOffset: length, byteLength: data.length });
    const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4);
    data.copy(padded);
    parts.push(padded);
    length += padded.length;
    return views.length - 1;
  };
  const floats = (values: number[], type: string, width: number): number => {
    const all = Float32Array.from(values);
    const columns = Array.from({ length: width }, (_, i) => [...all].filter((_, j) => j % width === i));
    accessors.push({
      bufferView: view(Buffer.from(all.buffer)), componentType: 5126, count: values.length / width, type,
      min: columns.map((c) => Math.min(...c)), max: columns.map((c) => Math.max(...c)),
    });
    return accessors.length - 1;
  };
  const attributes = {
    POSITION: floats(mesh.positions, "VEC3", 3),
    NORMAL: floats(mesh.normals, "VEC3", 3),
    TEXCOORD_0: floats(mesh.uvs, "VEC2", 2),
  };
  accessors.push({ bufferView: view(Buffer.from(Uint16Array.from(mesh.indices).buffer)), componentType: 5123, count: mesh.indices.length, type: "SCALAR" });
  const indices = accessors.length - 1;
  const material: Record<string, unknown> = { pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } };
  const json: Record<string, unknown> = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "Box", mesh: 0 }],
    meshes: [{ primitives: [{ attributes, indices, material: 0 }] }],
    materials: [material],
  };
  if (opts.rig !== undefined) {
    delete json.meshes;
    json.nodes = JOINTS.map(([name, , ...translation], i) => {
      const children = JOINTS.flatMap(([, parent], j) => (parent === i ? [j] : []));
      return { name: `mixamorig:${name}`, translation, ...(children.length > 0 ? { children } : {}) };
    });
    if (opts.speck === true) {
      const position = floats([0, 0, 0, 0.001, 0, 0, 0, 0.001, 0], "VEC3", 3);
      json.meshes = [{ primitives: [{ attributes: { POSITION: position } }] }];
      (json.nodes as unknown[]).push({ name: "_BindPoseRef", mesh: 0 });
      json.scenes = [{ nodes: [0, JOINTS.length] }];
    }
    if (opts.rig === "skin") json.skins = [{ joints: JOINTS.map((_, i) => i) }];
  }
  if (opts.texture === true) {
    json.images = [{ bufferView: view(redPNG()), mimeType: "image/png" }];
    json.textures = [{ source: 0 }];
    (material.pbrMetallicRoughness as Record<string, unknown>).baseColorTexture = { index: 0 };
  }
  if (opts.clips !== undefined) {
    json.animations = opts.clips.map((clip) => {
      const times = [0, clip.seconds / 2, clip.seconds];
      const turns = [0, Math.PI / 4, Math.PI / 2].flatMap((a) => quaternion(clip.axis, a));
      return {
        name: clip.name,
        samplers: [{ input: floats(times, "SCALAR", 1), output: floats(turns, "VEC4", 4), interpolation: "LINEAR" }],
        channels: (opts.rig === undefined ? [0] : TURNED).map((node) => ({ sampler: 0, target: { node, path: "rotation" } })),
      };
    });
  }
  json.buffers = [{ byteLength: length }];
  json.bufferViews = views;
  json.accessors = accessors;
  const text = Buffer.from(JSON.stringify(json));
  const head = Buffer.alloc(Math.ceil(text.length / 4) * 4, " ");
  text.copy(head);
  const chunkHead = (size: number, type: number): Buffer => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(size, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  const header = Buffer.alloc(12);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + head.length + 8 + length, 8);
  return Buffer.concat([header, chunkHead(head.length, 0x4e4f534a), head, chunkHead(length, 0x004e4942), ...parts]);
}

// TICKS is fbx's unit of time, this many a second.
const TICKS = 46186158000;

// fbx is an ascii fbx 7.4 of the box, or of the bones alone in centimetres,
// with a stack per clip. its parser reads nesting from the tabs. with speck
// the bones hang from a red mesh of one triangle, a thousandth of a
// centimetre wide, and the clips turn that mesh alone.
export function fbx(clips: Clip[] = [], rig = false, speck = false): string {
  const mesh = box(1, 0);
  const polygons = mesh.indices.length / 6;
  const corners = Array.from({ length: polygons * 4 }, (_, i) => (i % 4 === 3 ? -i - 1 : i));
  const array = (name: string, values: number[], tabs: string) =>
    `${tabs}${name}: *${values.length} {\n${tabs}\ta: ${values.join(",")}\n${tabs}} \n`;
  let objects =
    `\tGeometry: 1000, "Geometry::Box", "Mesh" {\n` +
    array("Vertices", mesh.positions, "\t\t") +
    array("PolygonVertexIndex", corners, "\t\t") +
    `\t\tGeometryVersion: 124\n` +
    `\t\tLayerElementNormal: 0 {\n` +
    `\t\t\tVersion: 101\n\t\t\tName: ""\n` +
    `\t\t\tMappingInformationType: "ByPolygonVertex"\n\t\t\tReferenceInformationType: "Direct"\n` +
    array("Normals", mesh.normals, "\t\t\t") +
    `\t\t}\n` +
    `\t\tLayer: 0 {\n\t\t\tVersion: 100\n\t\t\tLayerElement:  {\n` +
    `\t\t\t\tType: "LayerElementNormal"\n\t\t\t\tTypedIndex: 0\n\t\t\t}\n\t\t}\n` +
    `\t}\n` +
    `\tModel: 2000, "Model::Box", "Mesh" {\n\t\tVersion: 232\n\t}\n` +
    `\tMaterial: 3000, "Material::Grey", "" {\n\t\tVersion: 102\n\t\tShadingModel: "phong"\n` +
    `\t\tProperties70:  {\n\t\t\tP: "DiffuseColor", "Color", "", "A",0.8,0.5,0.2\n\t\t}\n\t}\n`;
  let links = `\tC: "OO",2000,0\n\tC: "OO",1000,2000\n\tC: "OO",3000,2000\n`;
  if (rig) {
    objects = JOINTS.map(([name, , ...place], i) =>
      `\tModel: ${2000 + i}, "Model::mixamorig:${name}", "LimbNode" {\n\t\tVersion: 232\n\t\tProperties70:  {\n` +
      `\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${place.map((c) => c * 100).join(",")}\n\t\t}\n\t}\n`).join("");
    links = JOINTS.map(([, parent], i) => `\tC: "OO",${2000 + i},${parent < 0 ? 0 : 2000 + parent}\n`).join("");
  }
  const holder = JOINTS.length;
  if (speck) {
    objects +=
      `\tGeometry: 1000, "Geometry::_BindPoseRef", "Mesh" {\n` +
      array("Vertices", [0, 0, 0, 0.001, 0, 0, 0, 0.001, 0], "\t\t") +
      array("PolygonVertexIndex", [0, 1, -3], "\t\t") +
      `\t}\n` +
      `\tModel: ${2000 + holder}, "Model::_BindPoseRef", "Mesh" {\n\t\tVersion: 232\n\t}\n` +
      `\tMaterial: 3000, "Material::Red", "" {\n\t\tVersion: 102\n\t\tShadingModel: "phong"\n` +
      `\t\tProperties70:  {\n\t\t\tP: "DiffuseColor", "Color", "", "A",0.9,0,0\n\t\t}\n\t}\n`;
    links = links.replace(`\tC: "OO",2000,0\n`, `\tC: "OO",2000,${2000 + holder}\n`) +
      `\tC: "OO",${2000 + holder},0\n\tC: "OO",1000,${2000 + holder}\n\tC: "OO",3000,${2000 + holder}\n`;
  }
  const turned = speck ? [holder] : rig ? TURNED : [0];
  const turns = clips.flatMap((clip, i) => turned.map((joint, k) => ({ clip, i, joint, first: k === 0 })));
  turns.forEach(({ clip, i, joint, first }, n) => {
    const [stack, layer] = [4000 + i, 5000 + i];
    const [node, curve] = [6000 + n * 10, 7000 + n * 10];
    const end = clip.seconds * TICKS;
    const curves = (["x", "y", "z"] as const).map((axis, k) => {
      const values = [0, axis === clip.axis ? 45 : 0, axis === clip.axis ? 90 : 0];
      links += `\tC: "OP",${curve + k},${node}, "d|${axis.toUpperCase()}"\n`;
      return (
        `\tAnimationCurve: ${curve + k}, "AnimCurve::", "" {\n\t\tDefault: 0\n\t\tKeyVer: 4008\n` +
        array("KeyTime", [0, end / 2, end], "\t\t") +
        array("KeyValueFloat", values, "\t\t") +
        `\t}\n`
      );
    });
    if (first) {
      objects +=
        `\tAnimationStack: ${stack}, "AnimStack::${clip.name}", "" {\n` +
        `\t\tProperties70:  {\n\t\t\tP: "LocalStop", "KTime", "Time", "",${end}\n\t\t}\n\t}\n` +
        `\tAnimationLayer: ${layer}, "AnimLayer::Base", "" {\n\t}\n`;
      links += `\tC: "OO",${layer},${stack}\n`;
    }
    objects +=
      `\tAnimationCurveNode: ${node}, "AnimCurveNode::R", "" {\n` +
      `\t\tProperties70:  {\n\t\t\tP: "d|X", "Number", "", "A",0\n\t\t\tP: "d|Y", "Number", "", "A",0\n` +
      `\t\t\tP: "d|Z", "Number", "", "A",0\n\t\t}\n\t}\n` +
      curves.join("");
    links += `\tC: "OO",${node},${layer}\n\tC: "OP",${node},${2000 + joint}, "Lcl Rotation"\n`;
  });
  return (
    `; FBX 7.4.0 project file\n` +
    `FBXHeaderExtension:  {\n\tFBXHeaderVersion: 1003\n\tFBXVersion: 7400\n}\n` +
    `Objects:  {\n${objects}}\n` +
    `Connections:  {\n${links}}\n`
  );
}

// obj is the box as text, as most are: a material whose .mtl is not there,
// and no normals.
export function obj(): string {
  const { positions, indices } = box(1, 0);
  const rows = (word: string, values: number[]) => Array.from({ length: values.length / 3 }, (_, i) => `${word} ${values.slice(i * 3, i * 3 + 3).join(" ")}\n`).join("");
  return `mtllib box.mtl\no Box\n${rows("v", positions)}usemtl Grey\n${rows("f", indices.map((i) => i + 1))}`;
}

// models are the folder pack's files.
export function models(): Record<string, Buffer | string> {
  return {
    // textured, and tiny and far from the origin: only framing it shows it.
    "textured.glb": glb({ texture: true, size: 0.01, center: 500 }),
    "static.glb": glb(),
    "static.fbx": fbx(),
    "clips.glb": glb({ clips: [IDLE, WALK] }),
    "clips.fbx": fbx([IDLE, WALK]),
    "single.glb": glb({ clips: [IDLE] }),
    // clips and bones, with nothing to draw.
    "bones.glb": glb({ clips: [IDLE, WALK], rig: "skin" }),
    "bones.fbx": fbx([IDLE, WALK], true),
    "nodes.glb": glb({ clips: [IDLE, WALK], rig: "nodes" }),
    // the same bones under an exporter's placeholder mesh.
    "speck.fbx": fbx([WALK, IDLE], true, true),
    "broken.glb": Buffer.from("glTF\x02\x00\x00\x00not a real model"),
    "broken.fbx": "not an fbx file\n",
    "broken.obj": "not an obj file\n",
    "static.obj": obj(),
    // the stepping scenario's, in this order by path.
    "step_1.glb": glb({ clips: [IDLE] }),
    "step_2.fbx": fbx([WALK]),
    "step_3.glb": glb(),
  };
}

// writeModels writes the folder pack models3d into root.
export function writeModels(root: string): void {
  const dir = join(root, "models3d");
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(models())) writeFileSync(join(dir, name), data);
}
