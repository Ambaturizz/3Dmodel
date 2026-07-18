import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// --- Configuration ---
const LONG_PRESS_DURATION = 400; // ms

// --- State ---
let isPointerDown = false;
let pointerDownTime = 0;
let longPressTimeout = null;
let selectedColor = new THREE.Color(0xff0000); // Default to red
let currentMode = 'ROTATE'; // 'ROTATE' or 'PAINT'

const pointer = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

// --- Setup Three.js ---
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 4);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false; // Prevent model from moving out of center

// --- Lighting ---
const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(5, 5, 5);
scene.add(directionalLight);

const backLight = new THREE.DirectionalLight(0xffffff, 1);
backLight.position.set(-5, 5, -5);
scene.add(backLight);

// --- Paint Setup ---
// We will use Vertex Colors instead of a CanvasTexture because the model has mirrored UVs.
// Mirrored UVs cause texture painting to appear on both sides of the model.
// Vertex painting colors the actual physical geometry points independently.

// --- Load Models ---
let fullBodyModel = null;
let partsModel = null;
let activeModel = null;
const loader = new GLTFLoader();

let globalOffset = null;

function setupModel(model) {
  // Center model consistently across all parts
  if (!globalOffset) {
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    globalOffset = new THREE.Vector3(
      model.position.x - center.x,
      model.position.y - center.y,
      model.position.z - center.z
    );
  }
  model.position.add(globalOffset);
  
  // Ensure unique materials and vertex color support
  model.traverse((child) => {
    if (child.isMesh) {
      const newMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.4,
        metalness: 0.1
      });
      
      if (Array.isArray(child.material)) {
        child.material = child.material.map(() => newMaterial);
      } else {
        child.material = newMaterial;
      }
      
      const geometry = child.geometry;
      if (!geometry.attributes.color) {
        const count = geometry.attributes.position.count;
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
      }
    }
  });
}

// Load Human Body
loader.load('/human_body.glb', (gltf) => {
  fullBodyModel = gltf.scene;
  setupModel(fullBodyModel);
  scene.add(fullBodyModel);
  activeModel = fullBodyModel; // Default active
});

// Load Body Parts
loader.load('/body_part.glb', (gltf) => {
  partsModel = gltf.scene;
  setupModel(partsModel);
  scene.add(partsModel);
  partsModel.visible = false; // Hidden initially
  
  const partButtonsContainer = document.getElementById('part-buttons');
  const allMeshes = [];
  
  partsModel.traverse((child) => {
    if (child.isMesh) {
      allMeshes.push(child);
    }
  });
  
  // Custom names for the body parts based on index
  const partNames = ["Head", "Arms", "Legs", "Hands", "Feet"];
  
  // Generate buttons
  allMeshes.forEach((mesh, index) => {
    const btn = document.createElement('button');
    btn.className = 'part-btn';
    btn.innerText = partNames[index] || `Part ${index + 1}`;
    
    btn.addEventListener('click', () => {
      document.querySelectorAll('.part-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      if (fullBodyModel) fullBodyModel.visible = false;
      partsModel.visible = true;
      activeModel = partsModel;
      
      allMeshes.forEach(m => m.visible = false);
      mesh.visible = true;
    });
    
    partButtonsContainer.appendChild(btn);
  });
  
  // Logic for "Full Body" button
  const fullBodyBtn = document.querySelector('.part-btn[data-part="all"]');
  if (fullBodyBtn) {
    fullBodyBtn.addEventListener('click', () => {
      document.querySelectorAll('.part-btn').forEach(b => b.classList.remove('active'));
      fullBodyBtn.classList.add('active');
      
      if (fullBodyModel) fullBodyModel.visible = true;
      partsModel.visible = false;
      activeModel = fullBodyModel;
    });
  }
});

// --- Interaction Logic ---

function setMode(mode) {
  currentMode = mode;
  const indicator = document.getElementById('mode-indicator');
  if (mode === 'PAINT') {
    controls.enabled = false;
    container.style.cursor = 'crosshair';
    indicator.classList.add('show');
    indicator.innerHTML = 'Mode: <span>Painting</span>';
  } else {
    controls.enabled = true;
    container.style.cursor = 'grab';
    indicator.classList.remove('show');
  }
}

function updatePointer(event) {
  // Support both mouse and touch
  let clientX = event.clientX;
  let clientY = event.clientY;
  
  if (event.touches && event.touches.length > 0) {
    clientX = event.touches[0].clientX;
    clientY = event.touches[0].clientY;
  }

  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
}

function paintModel() {
  if (!activeModel) return;
  
  raycaster.setFromCamera(pointer, camera);
  const intersects = raycaster.intersectObject(activeModel, true);
  
  if (intersects.length > 0) {
    const intersect = intersects[0];
    const mesh = intersect.object;
    
    // We use vertex painting to avoid mirroring issues caused by UV maps
    const positions = mesh.geometry.attributes.position;
    const colors = mesh.geometry.attributes.color;
    
    if (!positions || !colors) return;
    
    // Convert intersect point to local space of the mesh
    const localPoint = mesh.worldToLocal(intersect.point.clone());
    
    // Get brush radius from slider (1 to 100)
    const brushSlider = document.getElementById('brush-slider');
    const sliderVal = brushSlider ? parseFloat(brushSlider.value) : 15;
    
    // Use an exponential curve so the slider can cover both tiny and huge scales:
    // slider 1 -> ~0.001, slider 50 -> 0.1, slider 100 -> 10
    const worldBrushRadius = Math.pow(10, (sliderVal / 25) - 3);
    
    // Convert world radius to local radius (crucial for models with different scales)
    const offsetPointWorld = intersect.point.clone().add(new THREE.Vector3(worldBrushRadius, 0, 0));
    const offsetPointLocal = mesh.worldToLocal(offsetPointWorld);
    const localBrushRadius = localPoint.distanceTo(offsetPointLocal);
    
    let colored = false;
    
    // Loop through all vertices and color those within the brush radius
    for (let i = 0; i < positions.count; i++) {
      const vx = positions.getX(i);
      const vy = positions.getY(i);
      const vz = positions.getZ(i);
      
      // Calculate squared distance for performance
      const dx = vx - localPoint.x;
      const dy = vy - localPoint.y;
      const dz = vz - localPoint.z;
      const distSq = dx*dx + dy*dy + dz*dz;
      
      if (distSq < localBrushRadius * localBrushRadius) {
        colors.setXYZ(i, selectedColor.r, selectedColor.g, selectedColor.b);
        colored = true;
      }
    }
    
    if (colored) {
      colors.needsUpdate = true;
    }
  }
}

let startPointer = { x: 0, y: 0 };

// Handling pointer events (Mouse + Touch unified)
container.addEventListener('pointerdown', (e) => {
  isPointerDown = true;
  pointerDownTime = Date.now();
  updatePointer(e);
  
  let clientX = e.clientX;
  let clientY = e.clientY;
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  }
  startPointer.x = clientX;
  startPointer.y = clientY;
  
  // Start long press timer
  longPressTimeout = setTimeout(() => {
    if (isPointerDown) {
      setMode('PAINT');
      paintModel(); // Paint the spot immediately upon entering mode
    }
  }, LONG_PRESS_DURATION);
});

container.addEventListener('pointermove', (e) => {
  if (!isPointerDown) return;
  
  updatePointer(e);
  
  if (currentMode === 'PAINT') {
    paintModel();
  } else {
    // Check if user moved mouse significantly before timeout
    let clientX = e.clientX;
    let clientY = e.clientY;
    if (e.touches && e.touches.length > 0) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    }
    
    const dist = Math.hypot(clientX - startPointer.x, clientY - startPointer.y);
    if (dist > 5) {
      // This allows normal OrbitControls drag to work without triggering paint
      clearTimeout(longPressTimeout);
    }
  }
});

const resetPointer = () => {
  isPointerDown = false;
  clearTimeout(longPressTimeout);
  if (currentMode === 'PAINT') {
    setMode('ROTATE');
  }
};

container.addEventListener('pointerup', resetPointer);
container.addEventListener('pointercancel', resetPointer);
container.addEventListener('pointerleave', resetPointer);

// --- Window Resize ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Animation Loop ---
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();

// --- Build Pain Selector UI ---
const painTypes = [
  { id: 'tumpul', title: 'Dull Pain', desc: 'Heavy and continuous pain', color: '#b59e35' },
  { id: 'tajam', title: 'Sharp Pain', desc: 'Piercing or cutting pain', color: '#c93d30' },
  { id: 'panas', title: 'Hot Pain', desc: 'Burning or hot sensation', color: '#d16630' },
  { id: 'berdenyut', title: 'Throbbing Pain', desc: 'Rhythmic pain like a pulse', color: '#6e41c4' },
  { id: 'tekanan', title: 'Pressure Pain', desc: 'Feeling of pressure or tightness', color: '#3e62df' }
];

const painListContainer = document.getElementById('pain-list');

painTypes.forEach((pain) => {
  const item = document.createElement('div');
  item.className = 'pain-item';
  
  const dot = document.createElement('div');
  dot.className = 'pain-item-dot';
  dot.style.backgroundColor = pain.color;
  
  const content = document.createElement('div');
  content.className = 'pain-item-content';
  
  const title = document.createElement('div');
  title.className = 'pain-item-title';
  title.innerText = pain.title;
  
  const desc = document.createElement('div');
  desc.className = 'pain-item-desc';
  desc.innerText = pain.desc;
  
  content.appendChild(title);
  content.appendChild(desc);
  
  item.appendChild(dot);
  item.appendChild(content);
  
  // Set initial selected color (Nyeri Tajam)
  if (pain.id === 'tajam') {
    item.classList.add('selected');
    selectedColor.set(pain.color);
  }
  
  item.addEventListener('click', () => {
    // Remove selected from all items and eraser
    document.querySelectorAll('.pain-item').forEach(el => el.classList.remove('selected'));
    const eraser = document.getElementById('eraser-btn');
    if (eraser) eraser.classList.remove('selected');
    
    // Add to this
    item.classList.add('selected');
    // Update selected color
    selectedColor.set(pain.color);
  });
  
  if (painListContainer) {
    painListContainer.appendChild(item);
  }
});

// --- Eraser Logic ---
const eraserBtn = document.getElementById('eraser-btn');
if (eraserBtn) {
  eraserBtn.addEventListener('click', () => {
    document.querySelectorAll('.pain-item').forEach(el => el.classList.remove('selected'));
    eraserBtn.classList.add('selected');
    // Set color to white (which acts as eraser since the base model is white)
    selectedColor.set('#ffffff');
  });
}
