import * as THREE from 'three';
// Студийно-закатное окружение: даёт блики на лаке, стекле и монетах.
export function createEnvironment(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 p; void main(){
      float y = p.y;
      vec3 sky = mix(vec3(1.25,.72,.42), vec3(.10,.19,.32), smoothstep(.0,.55,y));
      vec3 gr = mix(vec3(.10,.095,.10), vec3(.035), smoothstep(0.,-.6,y));
      vec3 c = mix(gr, sky, smoothstep(-.02,.03,y));
      c += vec3(3.2,1.9,1.) * pow(max(0., dot(p, normalize(vec3(.35,.12,-1.)))), 40.);
      gl_FragColor = vec4(c,1.); }`,
  })));
  const box = (w, h, d, x, y, z, i, c = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(26, 3, .1, 0, 26, 6, 5, 0xfff2e0);
  box(18, 1.6, .1, 0, 20, 24, 4, 0xe6f0ff);
  box(3, 14, .1, -26, 10, 8, 3.4, 0xfff0dc);
  box(3, 14, .1, 26, 10, 4, 3.4, 0xffe2c0);
  box(22, 4, .1, 0, 9, 34, 1.6, 0xdfe9f5);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.015).texture;
  pm.dispose();
  return t;
}
