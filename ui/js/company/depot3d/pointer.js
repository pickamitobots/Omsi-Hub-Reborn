// Pointer events are in viewport CSS pixels (after the launcher's CSS zoom),
// the camera in its own logical pixels, and WebGL in physical pixels.
export function pointerPixels(rect, size, clientX, clientY) {
  return [(clientX - rect.left) * size.w / Math.max(1, rect.width),
    (clientY - rect.top) * size.h / Math.max(1, rect.height)];
}

// Ray/box intersection used to pick the first visible bus or building, not the
// ground behind its roof. Handles rays parallel to one of the box faces.
export function rayBox(o, d, min, max) {
  let t0 = 0, t1 = Infinity;
  for (let k=0;k<3;k++) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k]<min[k] || o[k]>max[k]) return Infinity;
      continue;
    }
    const a=(min[k]-o[k])/d[k], b=(max[k]-o[k])/d[k];
    t0=Math.max(t0,Math.min(a,b)); t1=Math.min(t1,Math.max(a,b));
    if(t0>t1)return Infinity;
  }
  return t0;
}
