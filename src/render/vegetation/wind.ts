// Wind sway for vegetation materials (works with InstancedMesh). Bends vertices by height above the
// object's origin, with a per-instance phase so neighbouring plants don't move in lockstep.
import * as THREE from 'three';
import { globalUniforms } from '../../world/models/kit';

export function addWind(mat: THREE.Material, strength = 1, key = 'wind') {
  const prev = mat.onBeforeCompile;
  // Strength is a uniform (not baked into the source) so all wind materials share one shader program.
  const uStrength = { value: strength };
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uWind = uStrength;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 windOrigin = modelMatrix[3].xyz;
      #ifdef USE_INSTANCING
        windOrigin += (modelMatrix * vec4(instanceMatrix[3].xyz, 0.0)).xyz;
      #endif
      float windH = max(position.y, 0.0);
      float windPhase = windOrigin.x * 0.19 + windOrigin.z * 0.23;
      float gust = 0.6 + 0.4 * sin(uTime * 0.35 + windOrigin.x * 0.01);
      float bend = windH * windH * 0.0035 * uWind * gust;
      transformed.x += sin(uTime * 1.3 + windPhase) * bend + sin(uTime * 4.1 + position.x * 2.0 + windPhase) * 0.02 * windH * uWind;
      transformed.z += cos(uTime * 1.05 + windPhase) * bend * 0.7;`,
    );
  };
  // `key` names the shader *patch* (not the strength): materials with the same patches share a program.
  mat.customProgramCacheKey = () => key;
  return mat;
}
