import * as THREE from 'three';
const color = new THREE.Color(0xff0000);
try {
  color.set('#c93d30');
  console.log("Success:", color.r, color.g, color.b);
} catch (e) {
  console.error("Error:", e);
}
