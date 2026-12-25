import { Vector2, type Material } from 'three';

/** How much far things curve away, across and down. Set before each view is drawn. */
export const BEND = { value: new Vector2() };

const CURVE = `#include <project_vertex>
  mvPosition.xy += bend * mvPosition.z * mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;`;

/** Lets a material follow the curve of the world, so the way ahead rolls over the horizon. */
export function bendable<M extends Material>(material: M): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bend = BEND;
    shader.vertexShader = `uniform vec2 bend;\n${shader.vertexShader.replace('#include <project_vertex>', CURVE)}`;
  };
  return material;
}
