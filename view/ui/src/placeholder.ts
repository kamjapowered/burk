// placeholder.ts: the mesh an exporter adds to a file of bones and clips
// because it writes no skin without one: a triangle at the origin, say, a
// thousandth of a unit wide. drawn, it is all the camera frames. part of the
// viewer3d.js bundle (decisions/0031); app.js must not import it.
import { Bone, Box3, Line, Mesh, Object3D, Points, Triangle, Vector3 } from "three";
import { free } from "./model_load";

// TINY is the share of its skeleton's size under which a mesh is no body.
const TINY = 0.01;

// flat says whether mesh has no triangle with an area: none at all, or each
// with its corners in one place or one line.
function flat(mesh: Mesh): boolean {
  const { index, attributes: { position } } = mesh.geometry;
  if (position === undefined) return true;
  const count = index?.count ?? position.count;
  const corner = (i: number) => index?.getX(i) ?? i;
  const triangle = new Triangle();
  for (let i = 0; i + 2 < count; i += 3) {
    triangle.setFromAttributeAndIndices(position, corner(i), corner(i + 1), corner(i + 2));
    const { a, b, c } = triangle;
    const longest = Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a));
    if (triangle.getArea() > 1e-6 * longest) return false;
  }
  return true;
}

function sideOf(box: Box3): number {
  const size = box.getSize(new Vector3());
  return Math.max(size.x, size.y, size.z);
}

// placeholdersOf are object's meshes when it has bones and all it draws is
// flat, or tiny beside them; else none. how few its triangles are says
// nothing: a low-poly body is as large as its skeleton.
function placeholdersOf(object: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  const bones = new Box3();
  let others = false;
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    if (o instanceof Bone) bones.expandByPoint(new Vector3().setFromMatrixPosition(o.matrixWorld));
    if (o instanceof Mesh) meshes.push(o);
    others ||= o instanceof Line || o instanceof Points;
  });
  if (bones.isEmpty() || others) return [];
  const solid = meshes.filter((m) => !flat(m));
  if (solid.length === 0) return meshes;
  const drawn = new Box3();
  for (const mesh of solid) drawn.expandByObject(mesh);
  return sideOf(drawn) < TINY * sideOf(bones) ? meshes : [];
}

// dropPlaceholders puts an empty node in the place of each placeholder mesh
// of object: a clip's tracks may name it, and bones may hang from it.
export function dropPlaceholders(object: Object3D): void {
  for (const mesh of placeholdersOf(object)) {
    if (mesh.parent === null) continue;
    const node = new Object3D().copy(mesh, false);
    mesh.parent.add(node);
    mesh.removeFromParent();
    for (const child of [...mesh.children]) node.add(child);
    free(mesh);
  }
}
