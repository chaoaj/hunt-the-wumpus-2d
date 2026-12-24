// Shared shader code. The file itself is in the ranger's folder, so that folder has everything he needs.
import * as THREE from 'three';
import { FOG } from '../ranger/toon.js';
export * from '../ranger/toon.js';

// The lake and the birds have shaders of their own. This gives them the same haze as everything else.
Object.assign(THREE.ShaderChunk, FOG);
