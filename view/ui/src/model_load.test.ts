// the loaders' own work on a file's bytes: a binary .fbx's footer and an
// .obj's materials and normals. every file is built here.
import { expect, test } from "bun:test";
import { Bone, DoubleSide, LineSegments, Mesh, MeshStandardMaterial, Points } from "three";
import { loadModel, NEUTRAL, trimFooter } from "./model_load";

const bytesOf = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));

function little(value: number, size: number): number[] {
  return Array.from({ length: size }, (_, i) => Math.floor(value / 2 ** (8 * i)) % 256);
}

// Node is a binary .fbx's record, its props an id (a number) or a string.
interface Node {
  name: string;
  props?: (number | string)[];
  kids?: Node[];
}

const prop = (p: number | string) => (typeof p === "number" ? [...bytesOf("L"), ...little(p, 8)] : [...bytesOf("S"), ...little(p.length, 4), ...bytesOf(p)]);

function record(node: Node, at: number, width: number): number[] {
  const props = (node.props ?? []).map(prop);
  const size = props.flat().length;
  let body = [node.name.length, ...bytesOf(node.name), ...props.flat()];
  if (node.kids !== undefined) {
    for (const kid of node.kids) body = body.concat(record(kid, at + 3 * width + body.length, width));
    body = body.concat(little(0, 3 * width + 1));
  }
  return [...little(at + 3 * width + body.length, width), ...little(props.length, width), ...little(size, width), ...body];
}

// binaryFBX is one bone, "Hips", in a binary .fbx whose footer is footer
// bytes long, none of them zero, so a loader that reads them finds no end.
function binaryFBX(version: number, footer: number): ArrayBuffer {
  const width = version >= 7500 ? 8 : 4;
  let out = [...bytesOf("Kaydara FBX Binary  \0"), 0x1a, 0, ...little(version, 4)];
  for (const node of [
    { name: "Objects", kids: [{ name: "Model", props: [2000, "Hips\0\x01Model", "LimbNode"], kids: [{ name: "Version", props: [232] }] }] },
    { name: "Connections", kids: [{ name: "C", props: ["OO", 2000, 0] }] },
  ]) out = out.concat(record(node, out.length, width));
  return Uint8Array.from([...out, ...little(0, 3 * width + 1), ...Array.from({ length: footer }, () => 1)]).buffer;
}

async function bonesOf(data: ArrayBuffer): Promise<string[]> {
  const names: string[] = [];
  (await loadModel(data, "fbx")).object.traverse((o) => {
    if (o instanceof Bone) names.push(o.name);
  });
  return names;
}

for (const version of [7400, 7700]) {
  test(`a binary ${version} .fbx loads whatever its footer's length`, async () => {
    // 177 is mixamo's longest: 16 bytes of padding and a newline at the end.
    for (const footer of [160, 165, 176, 177, 192, 500]) expect(await bonesOf(binaryFBX(version, footer))).toEqual(["Hips"]);
  });
}

test("only a binary .fbx with too long a footer is cut, and only in its footer", () => {
  const long = binaryFBX(7700, 177);
  const cut = trimFooter(long);
  expect(cut.byteLength).toBe(long.byteLength - 17);
  expect(new Uint8Array(cut)).toEqual(new Uint8Array(long.slice(0, cut.byteLength)));
  const whole = binaryFBX(7700, 176);
  const ascii = Uint8Array.from(bytesOf("; FBX 7.4.0 project file\n" + "\n".repeat(400))).buffer;
  // a record that ends before it starts, and one past the end of the file.
  const [back, past] = [binaryFBX(7400, 300), binaryFBX(7400, 300)];
  new DataView(back).setUint32(27, 5, true);
  new DataView(past).setUint32(27, 1e9, true);
  // a record whose name runs past its end, and a version FBXLoader does not read.
  const [name, old] = [binaryFBX(7400, 300), binaryFBX(7400, 300)];
  new DataView(name).setUint32(27, 45, true);
  new DataView(name).setUint8(39, 255);
  new DataView(old).setUint32(23, 6100, true);
  for (const data of [whole, ascii, back, past, name, old, new ArrayBuffer(0), long.slice(0, 24)]) expect(trimFooter(data)).toBe(data);
});

test("a record that ends at 0 but is not all zeros does not end a binary .fbx", () => {
  for (const [version, width] of [[7400, 4], [7700, 8]] as const) {
    const footer = 300;
    const sentinel = binaryFBX(version, footer).byteLength - footer - (3 * width + 1);
    expect(trimFooter(binaryFBX(version, footer)).byteLength).toBe(sentinel + 3 * width + 1 + 160);
    // its property count, their length and its name's length, one at a time.
    for (const field of [width, 2 * width, 3 * width]) {
      const data = binaryFBX(version, footer);
      new DataView(data).setUint8(sentinel + field, 1);
      expect(trimFooter(data)).toBe(data);
    }
  }
});

const obj = async (text: string) => (await loadModel(new TextEncoder().encode(text).buffer as ArrayBuffer, "obj")).object.children;
const TRIANGLE = "v 0 0 0\nv 1 0 0\nv 0 1 0\n";

test("an .obj with no normals and a .mtl it does not have is drawn in the neutral material, with normals", async () => {
  const [mesh] = (await obj(`mtllib gone.mtl\n${TRIANGLE}usemtl Tile\nf 1 2 3\n`)) as [Mesh];
  const material = mesh.material as MeshStandardMaterial;
  expect(material).toBeInstanceOf(MeshStandardMaterial);
  expect([material.name, material.color.getHex(), material.side]).toEqual(["Tile", NEUTRAL, DoubleSide]);
  expect(Array.from(mesh.geometry.getAttribute("normal").array)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
});

test("an .obj's own normals, vertex colours and material groups are kept", async () => {
  const [mesh] = (await obj(
    "v 0 0 0 1 0 0\nv 1 0 0 1 0 0\nv 0 1 0 1 0 0\nvn 0 1 0\nusemtl a\nf 1//1 2//1 3//1\nusemtl b\nf 3//1 2//1 1//1\n",
  )) as [Mesh];
  const materials = mesh.material as MeshStandardMaterial[];
  expect(materials.map((m) => [m.name, m.vertexColors, m.color.getHex()])).toEqual([["a", true, 0xffffff], ["b", true, 0xffffff]]);
  expect(Array.from(mesh.geometry.getAttribute("normal").array).slice(0, 3)).toEqual([0, 1, 0]);
});

test("an .obj of lines or of points alone is drawn too, and one of nothing is refused", async () => {
  expect((await obj(`${TRIANGLE}l 1 2 3\n`))[0]).toBeInstanceOf(LineSegments);
  expect((await obj(TRIANGLE))[0]).toBeInstanceOf(Points);
  expect(await obj("# nothing\n").catch((e: unknown) => String(e))).toBe("Error: the .obj holds no vertices");
});

test("an .obj whose faces name vertices it does not have, or whose vertices are no numbers, is refused", async () => {
  for (const text of [`${TRIANGLE}f 1 2 9\n`, `${TRIANGLE}f 1 2 3\nf a b c\n`, "v 0 0 0\nv nan 0 0\nv 0 1 0\nf 1 2 3\n", "v 0 0 0\nv 1e999 0 0\n"]) {
    expect(await obj(text).catch((e: unknown) => String(e))).toBe("Error: the .obj has a vertex that is missing or not a number");
  }
});

test("an .obj whose faces name normals it does not have gets normals of its own", async () => {
  const [mesh] = (await obj(`${TRIANGLE}vn 0 1 0\nf 1//1 2//1 3//7\n`)) as [Mesh];
  expect(Array.from(mesh.geometry.getAttribute("normal").array)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
});
