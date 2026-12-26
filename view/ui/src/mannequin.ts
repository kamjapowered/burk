// mannequin.ts: a body for a model that is only bones and clips, as an
// animation pack's files are, a placeholder mesh (placeholder.ts) aside. its parts are children of the model's own
// bones, so whatever moves the bones moves it. part of the viewer3d.js
// bundle (decisions/0031); app.js must not import it.
import {
  Bone, Camera, LatheGeometry, Light, Matrix4, Mesh, MeshStandardMaterial, PropertyBinding, Quaternion, SphereGeometry, Vector2, Vector3,
  type AnimationClip, type BufferGeometry, type Object3D,
} from "three";
import { drawable, NEUTRAL } from "./model_load";
import { dropPlaceholders } from "./placeholder";

type Role =
  | "finger" | "toe" | "foot" | "forearm" | "hand" | "shoulder" | "arm" | "thigh" | "shin" | "neck" | "head" | "hips" | "spine";

// ROLES are matched in order: "LeftHandThumb1" is a finger before it is a
// hand, "LeftForeArm" a forearm before an arm.
const ROLES: readonly (readonly [Role, RegExp])[] = [
  ["finger", /thumb|index|middle|ring|pinky|finger/],
  ["toe", /toe|ball/],
  ["foot", /foot|ankle/],
  ["forearm", /forearm|lowerarm|lowarm|elbow/],
  ["hand", /hand|wrist/],
  ["shoulder", /shoulder|clavicle|collar/],
  ["arm", /arm(?!ature)/],
  ["thigh", /upleg|upperleg|thigh/],
  ["shin", /leg|calf|shin|knee/],
  ["neck", /neck/],
  ["head", /head(?!top|end|nub)/],
  ["hips", /hips?(?![a-z]{2})|pelvis/],
  ["spine", /spine|chest|torso|abdomen/],
];

// THICK is how thick a humanoid's limb is from a bone of each role, in units
// of the skeleton (unitOf).
const THICK: Readonly<Record<Role, number>> = {
  hips: 0.36, spine: 0.36, neck: 0.19, head: 0.12, shoulder: 0.18, arm: 0.19, forearm: 0.16, hand: 0.07, finger: 0.05,
  thigh: 0.3, shin: 0.22, foot: 0.15, toe: 0.1,
};

// slate joints stand out on the body, on a dark page and a light one.
const JOINT = 0x56657a;

function roleOf(node: Object3D): Role | null {
  const name = node.name.toLowerCase().replace(/[^a-z]/g, "");
  const role = ROLES.find(([, words]) => words.test(name))?.[0] ?? null;
  // some rigs name a thigh for the joint it turns in: LeftHip, then LeftKnee.
  return role === "hips" && /hip(?!s)/.test(name) && (isLeft(node) || isRight(node)) ? "thigh" : role;
}

// isLeft reads LeftFoot, foot_l, L_Foot and footL.
function isLeft(node: Object3D): boolean {
  return /left|(^|[^a-z])l([^a-z]|$)/i.test(node.name) || /[a-z]L$/.test(node.name);
}

function isRight(node: Object3D): boolean {
  return /right|(^|[^a-z])r([^a-z]|$)/i.test(node.name) || /[a-z]R$/.test(node.name);
}

// Limb reaches from the bone it is on to one below it. it is aimed again
// each time the scene moves: a clip may slide a bone as well as turn it.
class Limb extends Mesh {
  constructor(geometry: BufferGeometry, material: MeshStandardMaterial, readonly tip: Object3D, readonly radius: number) {
    super(geometry, material);
  }

  override updateMatrixWorld(force?: boolean): void {
    const end = new Vector3();
    for (let n: Object3D | null = this.tip; n !== null && n !== this.parent; n = n.parent) {
      if (n.matrixAutoUpdate) n.updateMatrix();
      end.applyMatrix4(n.matrix);
    }
    const length = end.length();
    this.visible = length > 0;
    if (length > 0) {
      this.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.divideScalar(length));
      this.scale.set(this.radius, length, this.radius);
    }
    super.updateMatrixWorld(force);
  }
}

// animated is the hierarchy clips move, the nodes in it that none does too: a
// .glb with no skin does not say which of its nodes are joints. a lone
// parent that stands still above it only holds it, and is left out.
function animated(object: Object3D, clips: readonly AnimationClip[]): Set<Object3D> {
  const names = new Set(clips.flatMap((c) => c.tracks.map((t) => PropertyBinding.parseTrackName(t.name).nodeName)));
  // a track of the root names no node, and would match every unnamed one.
  names.delete("");
  const moved = (node: Object3D) => names.has(node.name) || names.has(node.uuid);
  const below = (node: Object3D) => node.children.filter((c) => !(c instanceof Light || c instanceof Camera));
  const holds = (node: Object3D): boolean => moved(node) || below(node).some(holds);
  const found = new Set<Object3D>();
  const add = (node: Object3D) => {
    found.add(node);
    below(node).forEach(add);
  };
  const enter = (node: Object3D) => {
    if (moved(node) || (node !== object && below(node).length > 1)) add(node);
    else below(node).filter(holds).forEach(enter);
  };
  enter(object);
  return found;
}

function jointsOf(object: Object3D, clips: readonly AnimationClip[]): Set<Object3D> {
  const bones = new Set<Object3D>();
  object.traverse((o) => {
    if (o instanceof Bone) bones.add(o);
  });
  if (bones.size > 0) return bones;
  const nodes = animated(object, clips);
  return nodes.size > 1 ? nodes : new Set();
}

// bodyOf is the part of joints below a humanoid's hips, null when they are
// no humanoid's: a root on the floor and the ik targets beside the hips are
// no part of a body, nor are the twist bones inside a limb or the marker
// that says where the head ends.
function bodyOf(joints: Set<Object3D>): Set<Object3D> | null {
  for (const hips of joints) {
    if (roleOf(hips) !== "hips") continue;
    const body = new Set<Object3D>();
    hips.traverse((o) => {
      if (joints.has(o) && !/twist|roll|headtop|nub$/i.test(o.name)) body.add(o);
    });
    const roles = new Set([...body].map(roleOf));
    if (roles.has("thigh") && (roles.has("spine") || roles.has("head"))) return body;
  }
  return null;
}

const at = (node: Object3D) => new Vector3().setFromMatrixPosition(node.matrixWorld);

// Bones are the joints drawn, each with the nearest one above it.
type Bones = Map<Object3D, Object3D | null>;

function linked(joints: Set<Object3D>): Bones {
  const bones: Bones = new Map();
  for (const joint of joints) {
    let above = joint.parent;
    while (above !== null && !joints.has(above)) above = above.parent;
    bones.set(joint, above);
  }
  return bones;
}

// unitOf is the length every thickness is a share of, so a rig in metres and
// one in centimetres look the same: the bones' mean length, weighted by
// length so that a few tiny ones do not thin the body. fingers do not count.
function unitOf(bones: Bones): number {
  let [sum, squares] = [0, 0];
  for (const [bone, above] of bones) {
    if (above === null || roleOf(bone) === "finger") continue;
    const length = at(bone).distanceTo(at(above));
    sum += length;
    squares += length * length;
  }
  return sum > 0 ? squares / sum : 0;
}

// axes is a turn whose y is up and whose x is as near side as it can be.
function axes(up: Vector3, side: Vector3): Quaternion {
  const y = up.clone().normalize();
  let z = side.clone().normalize().cross(y);
  if (z.length() < 1e-3) z = new Vector3(Math.abs(y.x) < 0.9 ? 1 : 0, 0, Math.abs(y.x) < 0.9 ? 0 : 1).cross(y);
  z.normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
}

// Shapes are the two shapes and two materials every part shares.
interface Shapes {
  ball: SphereGeometry;
  limb: LatheGeometry;
  body: MeshStandardMaterial;
  joint: MeshStandardMaterial;
}

function shapesOf(): Shapes {
  // fullest a quarter of the way down, as a thigh or a forearm is.
  const profile = [[0.85, 0], [1, 0.25], [0.88, 0.6], [0.65, 1]].map(([r, y]) => new Vector2(r, y));
  return {
    ball: new SphereGeometry(1, 20, 14),
    limb: new LatheGeometry(profile, 16),
    body: new MeshStandardMaterial({ color: NEUTRAL, roughness: 0.75, metalness: 0 }),
    joint: new MeshStandardMaterial({ color: JOINT, roughness: 0.75, metalness: 0 }),
  };
}

// lump puts an ellipsoid of half sizes size at center, all in world units,
// on bone.
function lump(bone: Object3D, shapes: Shapes, center: Vector3, turn: Quaternion, size: Vector3): void {
  const mesh = new Mesh(shapes.ball, shapes.body);
  mesh.applyMatrix4(bone.matrixWorld.clone().invert().multiply(new Matrix4().compose(center, turn, size)));
  bone.add(mesh);
}

// flesh adds what limbs alone do not give a humanoid: pelvis, chest, head,
// and the hands and feet of a rig that ends at the wrist or the ankle.
function flesh(bones: Bones, shapes: Shapes, unit: number): void {
  const of = (role: Role) => [...bones.keys()].filter((b) => roleOf(b) === role);
  const pair = (all: Object3D[]): [Object3D, Object3D] | null => {
    const [left, right] = [all.find(isLeft), all.find((b) => !isLeft(b))];
    return left === undefined || right === undefined ? null : [left, right];
  };
  const sized = (x: number, y: number, z: number) => new Vector3(x, y, z).multiplyScalar(unit);
  const middle = ([a, b]: [Object3D, Object3D]) => at(a).lerp(at(b), 0.5);
  const hips = [...bones.keys()][0]!;
  const thighs = pair(of("thigh"));
  // those rigs name the upper arm a shoulder too: the bone above the elbow.
  const arms = pair(of("arm")) ?? pair(of("forearm").flatMap((b) => bones.get(b) ?? []));
  const top = arms !== null ? middle(arms) : at(of("head")[0] ?? of("spine")[0] ?? hips);
  const up = top.clone().sub(at(hips));
  if (thighs === null || up.length() === 0) return;
  const side = at(thighs[0]).sub(at(thighs[1]));

  const pelvis = middle(thighs).lerp(at(hips), 0.5);
  lump(hips, shapes, pelvis, axes(up, side), sized(side.length() / unit / 2 + 0.24, 0.4, 0.38));

  if (arms !== null) {
    let chest = bones.get(arms[0]) ?? hips;
    while (roleOf(chest) !== "spine" && chest !== hips) chest = bones.get(chest) ?? hips;
    const across = at(arms[0]).sub(at(arms[1]));
    const center = top.clone().addScaledVector(up.clone().normalize(), -0.3 * unit);
    lump(chest, shapes, center, axes(up, across), sized(across.length() / unit / 2, 0.66, 0.42));
  }
  // along is the way the limb that ends at bone goes, up for one with none.
  const along = (bone: Object3D) => {
    const above = bones.get(bone) ?? null;
    const way = above === null ? up.clone() : at(bone).sub(at(above));
    return (way.length() > 0 ? way : up.clone()).normalize();
  };
  const ends = new Set([...bones.keys()]);
  for (const above of bones.values()) if (above !== null) ends.delete(above);
  for (const head of of("head").slice(0, 1)) {
    lump(head, shapes, at(head).addScaledVector(along(head), 0.36 * unit), axes(along(head), side), sized(0.33, 0.46, 0.38));
  }
  for (const hand of of("hand").filter((b) => ends.has(b))) {
    lump(hand, shapes, at(hand).addScaledVector(along(hand), 0.28 * unit), axes(along(hand), side), sized(0.15, 0.32, 0.15));
  }
  for (const foot of of("foot").filter((b) => ends.has(b))) {
    const turn = axes(along(foot).negate(), side);
    const ahead = new Vector3(0, 0, 1).applyQuaternion(turn);
    lump(foot, shapes, at(foot).addScaledVector(ahead, 0.25 * unit), turn, sized(0.17, 0.15, 0.46));
  }
}

// attachMannequin gives object a body on its own bones, or on the nodes
// clips move when it has none, in the pose it is in. it says whether it did:
// a model that already draws something but a placeholder, or has no
// skeleton, is left alone.
// the parts are freed with the object (model_load.ts).
export function attachMannequin(object: Object3D, clips: readonly AnimationClip[]): boolean {
  dropPlaceholders(object);
  if (drawable(object)) return false;
  const joints = jointsOf(object, clips);
  if (joints.size === 0) return false;
  object.updateMatrixWorld(true);
  const body = bodyOf(joints);
  const bones = linked(body ?? joints);
  // bones all in one place have no length: one ball still shows the clip.
  const unit = unitOf(bones) || 1;
  const shapes = shapesOf();
  // local is a world length on bone, whatever scale the rig is in.
  const local = (bone: Object3D, length: number) => length / (bone.matrixWorld.getMaxScaleOnAxis() || 1);

  const thick = (from: Object3D, to: Object3D, length: number): number => {
    const role = body === null ? null : roleOf(from);
    if (role === null) return Math.min(0.16 * length, 0.3 * unit);
    // what joins the trunk to an arm, a leg or the neck is inside it.
    const joins = (role === "hips" || role === "spine") && roleOf(to) !== "spine";
    return Math.min(joins ? 0.18 : THICK[role], role === "finger" ? (0.4 * length) / unit : Infinity) * unit;
  };
  const balls = new Map<Object3D, number>();
  const swell = (bone: Object3D, radius: number) => balls.set(bone, Math.max(balls.get(bone) ?? 0, radius));
  for (const [bone, above] of bones) {
    if (above === null) continue;
    const length = at(bone).distanceTo(at(above));
    if (length < unit * 1e-3) continue;
    const radius = thick(above, bone, length);
    above.add(new Limb(shapes.limb, shapes.body, bone, local(above, radius)));
    swell(above, radius * 0.98);
    swell(bone, radius * 0.7);
  }
  if (balls.size === 0) balls.set([...bones.keys()][0]!, 0.3 * unit);
  for (const [bone, radius] of balls) {
    const role = body === null ? null : roleOf(bone);
    const trunk = role === "hips" || role === "spine" || role === "head";
    const ball = new Mesh(shapes.ball, trunk ? shapes.body : shapes.joint);
    ball.scale.setScalar(local(bone, radius));
    bone.add(ball);
  }
  if (body !== null) flesh(bones, shapes, unit);
  return true;
}
