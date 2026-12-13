// Tabulate inverse radius along Schwarzschild rays. The critical impact
// parameter is our unit of length, so 3GM/c² = 1/sqrt(3).
uniform vec2 lutSize;
const float TAU = 6.28318530718;
float acceleration(float u) {
  return u * (0.57735026919 * u - 1.0);
}
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5) / (lutSize - 1.0);
  float impact = 0.01 + 11.99 * uv.x * uv.x;
  float dt = uv.y * TAU / 96.0;
  float u = 0.0;
  float v = 1.0 / impact;
  for (int i = 0; i < 96; ++i) {
    float a = acceleration(u);
    float mid = u + 0.5 * dt * v + 0.125 * dt * dt * a;
    float next = u + dt * v + 0.5 * dt * dt * acceleration(mid);
    v += dt * (a + 4.0 * acceleration(mid) + acceleration(next)) / 6.0;
    u = next;
    if (u > 2.6 || u < 0.0) break;
  }
  // Two channels keep sub-texel precision even on RGBA8-only hardware.
  float value = clamp(u / 2.6, 0.0, 1.0) * 255.0;
  gl_FragColor = vec4(floor(value) / 255.0, fract(value), 0.0, 1.0);
}
