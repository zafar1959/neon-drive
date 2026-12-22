import * as THREE from 'three';

// Общий изгиб дороги: применяется ко всем материалам сцены в вершинном шейдере.
export const bend = { value: new THREE.Vector2(0, 0) };
THREE.ShaderChunk.common += '\nuniform vec2 uBend;\n';
THREE.ShaderChunk.project_vertex = THREE.ShaderChunk.project_vertex.replace(
  'gl_Position = projectionMatrix * mvPosition;',
  `float bz = max(0.0, -mvPosition.z - 8.0);
   mvPosition.x += uBend.x * bz * bz;
   mvPosition.y += uBend.y * bz * bz;
   gl_Position = projectionMatrix * mvPosition;`
);

export function bent(material, patch) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = bend;
    if (patch) patch(shader);
  };
  if (patch) material.customProgramCacheKey = () => patch.toString();
  return material;
}

export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  Object.assign(t, opts);
  return t;
}

export function glowTexture() {
  return canvasTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,.45)');
    r.addColorStop(0.6, 'rgba(255,255,255,.1)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
}
