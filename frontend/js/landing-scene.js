// Draws the wardrobe for a given scroll progress. The canvas and the still images share this camera and a 4:3 box,
// so the model can replace the image without a jump.
import * as THREE from "three";
import { partOffset } from "./landing-timeline.js";

const ASPECT = 4 / 3, FOV = 26;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

export function createScene(canvas, model) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, ASPECT, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xfff1dd, 0x3a2d20, 1.5));
  const lamp = new THREE.SpotLight(0xffdcae, 190, 0, 0.5, 0.8);
  lamp.position.set(-2.6, 5.2, 5.6);
  lamp.target.position.set(0.3, 1, 0.6);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.radius = 5;
  lamp.shadow.bias = -0.0006;
  const fill = new THREE.DirectionalLight(0xffe6c8, 0.7);
  fill.position.set(5, 2, 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  floor.receiveShadow = true;
  scene.add(lamp, lamp.target, fill, floor, model);

  const parts = model.children.map((part) => {
    if (!partOffset(part.name, 0)) throw new Error(`Unknown wardrobe part: ${part.name}`);
    part.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    return { part, home: part.position.clone() };
  });

  return {
    resize() {
      const zoom = canvas.getBoundingClientRect().width / canvas.clientWidth || 1;  // the "text size" setting zooms <body>
      renderer.setPixelRatio(Math.min(devicePixelRatio * zoom, 2));
      renderer.setSize(canvas.clientWidth, canvas.clientWidth / ASPECT, false);
    },
    render(p) {
      for (const { part, home } of parts) {
        const [x, y, z] = partOffset(part.name, p);
        part.position.set(home.x + x, home.y + y, home.z + z);
      }
      // The camera follows how open the wardrobe is, read from its widest movers.
      const doors = partOffset("door_1", p)[2] / partOffset("door_1", 0.5)[2], body = partOffset("top", p)[1] / partOffset("top", 0.6)[1];
      const open = 0.75 * doors + 0.25 * body;
      model.position.y = 0.12 * body;
      const yaw = mix(-0.5, -0.72, open) + 0.08 * smooth(p), distance = mix(6.5, 9.7, open), x = mix(0, 0.62, open), y = mix(1.2, 1.28, open);
      camera.position.set(x + Math.sin(yaw) * distance, y + distance * 0.13, 0.3 + Math.cos(yaw) * distance);
      camera.lookAt(x, y, 0.3 + 0.35 * open);
      renderer.render(scene, camera);
    },
  };
}
