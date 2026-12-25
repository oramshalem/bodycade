// Serves MediaPipe's wasm from our own origin, so the game works offline, and
// ships the licenses of the libraries that end up in the build.
import { copyFileSync, mkdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const files = {
  '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js': 'wasm/vision_wasm_module_internal.js',
  '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm': 'wasm/vision_wasm_module_internal.wasm',
  '@mediapipe/tasks-vision/LICENSE': 'licenses/mediapipe.txt',
  '@mediapipe/tasks-vision/NOTICE': 'licenses/mediapipe-notice.txt',
  'three/LICENSE': 'licenses/three.txt',
};
for (const folder of ['wasm', 'licenses']) mkdirSync(new URL(`public/${folder}/`, root), { recursive: true });
for (const [from, to] of Object.entries(files)) {
  copyFileSync(new URL(`node_modules/${from}`, root), new URL(`public/${to}`, root));
}
