import * as THREE from 'three';
import { ARENA_CONFIG } from '../config/ArenaConfig';
import type { MaterialLibrary } from '../assets/MaterialLibrary';
import type { ResourceRegistry } from '../core/ResourceRegistry';

/**
 * Composite multi-part professional FINA water polo goal.
 * Local orientation: goal mouth sits at local X = 0 facing +X; rear frame extends toward -X.
 * Caller mirrors with rotation.y = Math.PI for the +X East goal.
 */
export function createWaterPoloGoal(
  name: string,
  materials: MaterialLibrary,
  registry: ResourceRegistry,
): THREE.Group {
  const group = new THREE.Group();
  group.name = name;

  const { innerWidth, innerHeight, depth, frameThickness } = ARENA_CONFIG.goal;
  const halfW = innerWidth * 0.5;
  const postX = 0;
  const backX = -depth;
  const r = frameThickness * 0.5;

  // Shared geometries for both posts & supports
  const postHeight = innerHeight + 0.24; // Extends slightly below water into buoyancy frame
  const postGeo = registry.trackGeometry(new THREE.BoxGeometry(frameThickness, postHeight, frameThickness));
  const crossbarGeo = registry.trackGeometry(
    new THREE.BoxGeometry(frameThickness, frameThickness, innerWidth + frameThickness * 2),
  );
  const cornerCapGeo = registry.trackGeometry(
    new THREE.BoxGeometry(frameThickness * 1.12, frameThickness * 1.12, frameThickness * 1.12),
  );

  // 1. Primary white aluminum front posts (Left / Right)
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, materials.goalAluminum);
    post.position.set(postX, innerHeight * 0.5 - 0.1, side * (halfW + r));
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);

    // Top corner gusset elbow
    const cap = new THREE.Mesh(cornerCapGeo, materials.goalAluminum);
    cap.position.set(postX, innerHeight + r, side * (halfW + r));
    cap.castShadow = true;
    group.add(cap);
  }

  // 2. Front crossbar
  const crossbar = new THREE.Mesh(crossbarGeo, materials.goalAluminum);
  crossbar.position.set(postX, innerHeight + r, 0);
  crossbar.castShadow = true;
  crossbar.receiveShadow = true;
  group.add(crossbar);

  // 3. Rear upper horizontal support bar
  const rearBarGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.022, 0.022, innerWidth + frameThickness * 2, 12));
  const rearUpperBar = new THREE.Mesh(rearBarGeo, materials.stainlessSteel);
  rearUpperBar.rotation.x = Math.PI / 2;
  rearUpperBar.position.set(backX, innerHeight - 0.06, 0);
  rearUpperBar.castShadow = true;
  group.add(rearUpperBar);

  // 4. Curved side stanchions connecting front top corners to rear pontoon deck
  for (const side of [-1, 1]) {
    const z = side * (halfW + r);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(postX, innerHeight + r, z),
      new THREE.Vector3(backX * 0.72, innerHeight + 0.02, z),
      new THREE.Vector3(backX, innerHeight * 0.55, z),
      new THREE.Vector3(backX - 0.08, 0.04, z),
    ]);
    const strutGeo = registry.trackGeometry(new THREE.TubeGeometry(curve, 16, 0.024, 10, false));
    const strut = new THREE.Mesh(strutGeo, materials.stainlessSteel);
    strut.castShadow = true;
    group.add(strut);

    // Lower diagonal brace at waterline
    const braceGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.018, 0.018, depth + 0.08, 10));
    const brace = new THREE.Mesh(braceGeo, materials.stainlessSteel);
    brace.rotation.z = Math.PI / 2;
    brace.position.set(backX * 0.5, 0.06, z);
    group.add(brace);
  }

  // 5. Buoyant foam pontoons (side floats + rear stabilizer bar with red championship accent bands)
  const sideFloatGeo = registry.trackGeometry(new THREE.BoxGeometry(depth + 0.52, 0.12, 0.19));
  const sideBandGeo = registry.trackGeometry(new THREE.BoxGeometry(0.24, 0.126, 0.198));
  for (const side of [-1, 1]) {
    const z = side * (halfW + 0.11);
    const pontoon = new THREE.Mesh(sideFloatGeo, materials.goalFloatWhite);
    pontoon.position.set(backX * 0.5 - 0.06, 0.02, z);
    pontoon.castShadow = true;
    pontoon.receiveShadow = true;
    group.add(pontoon);

    const stripe = new THREE.Mesh(sideBandGeo, materials.goalFloatRed);
    stripe.position.set(backX * 0.5 - 0.06, 0.02, z);
    group.add(stripe);
  }

  const rearFloatGeo = registry.trackGeometry(new THREE.BoxGeometry(0.18, 0.12, innerWidth + 0.42));
  const rearPontoon = new THREE.Mesh(rearFloatGeo, materials.goalFloatWhite);
  rearPontoon.position.set(backX - 0.16, 0.02, 0);
  rearPontoon.castShadow = true;
  group.add(rearPontoon);

  // 6. Woven diamond goal net (back, top, left side, right side)
  const backNetGeo = registry.trackGeometry(new THREE.PlaneGeometry(innerWidth + 0.06, innerHeight + 0.12, 6, 4));
  // Subtle natural sag curve on the back net
  const bPos = backNetGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const u = bPos.getX(i) / (innerWidth * 0.5);
    const v = (bPos.getY(i) + innerHeight * 0.5) / innerHeight;
    const sag = (1 - u * u * 0.7) * Math.sin(v * Math.PI) * -0.14;
    bPos.setZ(i, sag);
  }
  backNetGeo.computeVertexNormals();
  const backNet = new THREE.Mesh(backNetGeo, materials.goalNet);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(backX, innerHeight * 0.5, 0);
  group.add(backNet);

  const topNetGeo = registry.trackGeometry(new THREE.PlaneGeometry(depth, innerWidth + 0.04, 4, 6));
  const tPos = topNetGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const u = (tPos.getX(i) + depth * 0.5) / depth;
    const sag = Math.sin(u * Math.PI) * -0.05;
    tPos.setZ(i, sag);
  }
  topNetGeo.computeVertexNormals();
  const topNet = new THREE.Mesh(topNetGeo, materials.goalNet);
  topNet.rotation.x = Math.PI / 2;
  topNet.position.set(backX * 0.5, innerHeight - 0.01, 0);
  group.add(topNet);

  const sideNetGeo = registry.trackGeometry(new THREE.PlaneGeometry(depth, innerHeight + 0.1, 4, 3));
  for (const side of [-1, 1]) {
    const sideNet = new THREE.Mesh(sideNetGeo, materials.goalNet);
    sideNet.position.set(backX * 0.5, innerHeight * 0.5, side * (halfW + r));
    group.add(sideNet);
  }

  // 7. Subtle underwater anchor tether lines down to basin floor
  const tetherGeo = registry.trackGeometry(new THREE.CylinderGeometry(0.008, 0.008, 1.85, 6));
  const tetherMat = registry.trackMaterial(
    new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.55 }),
  );
  for (const side of [-1, 1]) {
    const tether = new THREE.Mesh(tetherGeo, tetherMat);
    tether.position.set(backX - 0.15, -0.95, side * halfW);
    group.add(tether);
  }

  return group;
}
