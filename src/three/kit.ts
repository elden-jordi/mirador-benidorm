import * as THREE from "three";

/** Small seeded random numbers, so the town looks the same on every visit. */
export function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function lerpColor(a: string, b: string, k: number) {
  return new THREE.Color(a).lerp(new THREE.Color(b), k);
}

/**
 * A facade: one tile is 2 x 2 floors of windows. `lit` draws only the windows
 * that have a light on at night, in black and warm white, for the emissive map.
 */
export function facadeTexture(lit: boolean) {
  const W = 64, H = 64;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const r = rand(lit ? 7 : 3);
  g.fillStyle = lit ? "#000" : "#ffffff";
  g.fillRect(0, 0, W, H);
  const cols = 4, rows = 4;
  for (let y = 0; y < rows; y++) {
    if (!lit) {
      // balcony line under each floor
      g.fillStyle = "#d9dee8";
      g.fillRect(0, y * 16 + 13, W, 3);
    }
    for (let x = 0; x < cols; x++) {
      const px = x * 16 + 3, py = y * 16 + 3;
      if (lit) {
        if (r() < 0.55) { g.fillStyle = r() < 0.8 ? "#ffd9a0" : "#bfe1ff"; g.fillRect(px, py, 10, 8); }
      } else {
        g.fillStyle = r() < 0.15 ? "#8ea6c4" : "#6f86a8";
        g.fillRect(px, py, 10, 8);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.magFilter = THREE.LinearFilter;
  return t;
}
