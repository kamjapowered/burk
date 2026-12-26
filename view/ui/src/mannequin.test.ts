// the mannequin a model of bones alone is given, on skeletons built here.
import { expect, test } from "bun:test";
import {
  AnimationClip, AnimationMixer, Bone, Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, QuaternionKeyframeTrack, Vector3,
  VectorKeyframeTrack,
} from "three";
import { attachMannequin } from "./mannequin";
import { drawable, free } from "./model_load";

// PERSON is each joint's name, its parent's and its place from there.
const PERSON: [string, string, number, number, number][] = [
  ["Hips", "", 0, 1, 0], ["Spine", "Hips", 0, 0.2, 0], ["Neck", "Spine", 0, 0.3, 0], ["Head", "Neck", 0, 0.1, 0],
  ["LeftArm", "Spine", 0.18, 0.2, 0], ["LeftForeArm", "LeftArm", 0.28, 0, 0], ["LeftHand", "LeftForeArm", 0.27, 0, 0],
  ["RightArm", "Spine", -0.18, 0.2, 0], ["RightForeArm", "RightArm", -0.28, 0, 0], ["RightHand", "RightForeArm", -0.27, 0, 0],
  ["LeftUpLeg", "Hips", 0.09, -0.05, 0], ["LeftLeg", "LeftUpLeg", 0, -0.43, 0], ["LeftFoot", "LeftLeg", 0, -0.42, 0],
  ["RightUpLeg", "Hips", -0.09, -0.05, 0], ["RightLeg", "RightUpLeg", 0, -0.43, 0], ["RightFoot", "RightLeg", 0, -0.42, 0],
];

function person(size = 1, make: () => Object3D = () => new Bone()): Group {
  const root = new Group();
  const made = new Map<string, Object3D>();
  for (const [name, parent, x, y, z] of PERSON) {
    const joint = make();
    joint.name = `mixamorig${name}`;
    joint.position.set(x * size, y * size, z * size);
    (made.get(parent) ?? root).add(joint);
    made.set(name, joint);
  }
  return root;
}

// chain is n joints in a row, a unit apart, that no name says are a person.
function chain(n: number, make: () => Object3D): Group {
  const root = new Group();
  let last: Object3D = root;
  for (let i = 0; i < n; i++) {
    const joint = make();
    joint.name = `link${i}`;
    joint.position.y = i === 0 ? 0 : 1;
    last.add(joint);
    last = joint;
  }
  return root;
}

const turning = (node: string) => new AnimationClip("turn", 1, [new QuaternionKeyframeTrack(`${node}.quaternion`, [0, 1], [0, 0, 0, 1, 0, 0, 1, 0])]);

function meshesOf(object: Object3D): Mesh[] {
  const out: Mesh[] = [];
  object.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
}

function sizeOf(object: Object3D): Vector3 {
  object.updateMatrixWorld(true);
  return new Box3().setFromObject(object).getSize(new Vector3());
}

test("a skeleton of bones gets parts on its own bones", () => {
  const root = person();
  expect(attachMannequin(root, [])).toBe(true);
  const meshes = meshesOf(root);
  expect(meshes.length > PERSON.length).toBe(true);
  for (const mesh of meshes) expect(mesh.parent).toBeInstanceOf(Bone);
  const size = sizeOf(root);
  expect(size.y > 1.6).toBe(true);
  expect(size.y < 2).toBe(true);
});

test("a rig that names thighs and upper arms for their joints gets the same body", () => {
  const names: Record<string, string> = {
    Arm: "Shoulder", ForeArm: "Elbow", Hand: "Wrist", UpLeg: "Hip", Leg: "Knee", Foot: "Ankle",
  };
  const [plain, joints] = [person(), person()];
  joints.traverse((o) => {
    const [, side, part] = /^mixamorig(Left|Right)(.+)$/.exec(o.name) ?? [];
    if (side !== undefined) o.name = side + names[part!]!;
  });
  attachMannequin(plain, []);
  attachMannequin(joints, []);
  // the head, pelvis, chest, hands and feet are parts only a humanoid gets.
  expect(meshesOf(joints)).toHaveLength(meshesOf(plain).length);
  const [a, b] = [sizeOf(plain), sizeOf(joints)];
  for (const axis of ["x", "y", "z"] as const) expect(Math.abs(b[axis] - a[axis]) < 0.02).toBe(true);
});

test("bones no name says are a person's are still joined up", () => {
  const root = chain(4, () => new Bone());
  expect(attachMannequin(root, [])).toBe(true);
  expect(sizeOf(root).y > 3).toBe(true);
});

test("nodes a clip moves stand in for bones, with the ones below them and not a holder above", () => {
  const root = chain(4, () => new Object3D());
  expect(attachMannequin(root, [turning("link1")])).toBe(true);
  const on = new Set(meshesOf(root).map((m) => m.parent!.name));
  expect([...on].sort()).toEqual(["link1", "link2", "link3"]);
});

test("a clip that moves one arm of a person with no bones still shows all of them", () => {
  const root = person(1, () => new Object3D());
  expect(attachMannequin(root, [turning("mixamorigLeftArm")])).toBe(true);
  expect(sizeOf(root).y > 1.6).toBe(true);
});

test("a rig in metres and one in centimetres look the same", () => {
  const [metres, centimetres] = [person(1), person(100)];
  attachMannequin(metres, []);
  attachMannequin(centimetres, []);
  const [a, b] = [sizeOf(metres), sizeOf(centimetres).divideScalar(100)];
  for (const axis of ["x", "y", "z"] as const) expect(Math.abs(b[axis] - a[axis]) < 1e-4).toBe(true);
});

test("a rig scaled down by a node above it looks the same too", () => {
  const [plain, scaled] = [person(1), person(100)];
  scaled.scale.setScalar(0.01);
  attachMannequin(plain, []);
  attachMannequin(scaled, []);
  const [a, b] = [sizeOf(plain), sizeOf(scaled)];
  for (const axis of ["x", "y", "z"] as const) expect(Math.abs(b[axis] - a[axis]) < 1e-4).toBe(true);
});

test("a root on the floor is not joined to the hips", () => {
  const root = new Bone();
  root.name = "root";
  root.add(...person().children);
  attachMannequin(root, []);
  expect(root.children.filter((c) => c instanceof Mesh)).toEqual([]);
});

test("a limb follows a bone the clip slides", () => {
  const root = chain(2, () => new Bone());
  attachMannequin(root, []);
  const mixer = new AnimationMixer(root);
  mixer.clipAction(new AnimationClip("slide", 1, [new VectorKeyframeTrack("link1.position", [0, 1], [0, 5, 0, 0, 5, 0])])).play();
  mixer.update(0);
  expect(sizeOf(root).y > 5).toBe(true);
});

test("a model with a mesh is left as it is", () => {
  const root = person();
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  root.add(mesh);
  expect(attachMannequin(root, [turning("mixamorigHips")])).toBe(false);
  expect(meshesOf(root)).toEqual([mesh]);
});

test("a model with no bones and no node a clip moves gets nothing", () => {
  const root = new Group();
  root.add(new Object3D());
  expect(attachMannequin(root, [])).toBe(false);
  expect(attachMannequin(root, [turning("gone")])).toBe(false);
  expect(drawable(root)).toBe(false);
});

test("freeing the model frees every geometry and material of the mannequin", () => {
  const root = person();
  attachMannequin(root, []);
  const held = new Set(meshesOf(root).flatMap((m) => [m.geometry, m.material].flat()));
  const freed = new Set<unknown>();
  for (const thing of held) thing.addEventListener("dispose", () => freed.add(thing));
  free(root);
  expect(held.size > 0).toBe(true);
  expect(freed.size).toBe(held.size);
});
