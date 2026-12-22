// Fits hidden parts to the finished body: runs once, after every module is built and before baking.
import { THREE, PARTS } from './core.js';
import { SHAPE } from './body.js';

// Last pass over trims that sit against the shell: any vertex closer to the skin than `gap` is moved inwards.
export function keepInside(ids, gap = () => 0.012) {
  const F = SHAPE.F, v = new THREE.Vector3(), h = 1e-3, inv = new THREE.Matrix4();
  for (const id of ids) {
    const p = PARTS.get(id); if (!p) continue;
    p.updateWorldMatrix(true, true);
    p.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const pos = o.geometry.getAttribute('position'); let moved = false; inv.copy(o.matrixWorld).invert();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const g = gap(v.x, v.y, Math.abs(v.z));
        if (F(v.x, v.y, v.z) <= -g) continue;
        for (let k = 0; k < 6; k++) {
          const f = F(v.x, v.y, v.z); if (f <= -g + 1e-4) break;
          const gx = F(v.x + h, v.y, v.z) - F(v.x - h, v.y, v.z), gy = F(v.x, v.y + h, v.z) - F(v.x, v.y - h, v.z), gz = F(v.x, v.y, v.z + h) - F(v.x, v.y, v.z - h);
          const L = Math.hypot(gx, gy, gz) || 1, step = (f + g) / Math.max(0.5, L / (2 * h)) / L;
          v.x -= gx * step; v.y -= gy * step; v.z -= gz * step;
        }
        v.applyMatrix4(inv); pos.setXYZ(i, v.x, v.y, v.z); moved = true;
      }
      if (moved) { pos.needsUpdate = true; o.geometry.computeVertexNormals(); }
    });
  }
}

export function fitToBody() {
  keepInside(['in_headliner','in_sills','in_grabhandles','in_visors','in_courtesy','in_pillar_a','in_pillar_b','in_pillar_c','in_pillar_d','in_boot_trims','in_boot_sill','in_loadfloor','in_loadcover','in_belts_rear','in_belt_drv','in_belt_pas','in_mirror']);
  // Front structure: tucked right behind the headlamp housings at the corners, just under the skin elsewhere.
  keepInside(['ch_slam', 'ch_tower_fl', 'ch_tower_fr', 'ch_firewall', 'cool_topcover'], (x, y, az) => (x > 1.6 && az > 0.42 && y > 0.5 && y < 0.79 ? 0.125 : 0.016));
}
