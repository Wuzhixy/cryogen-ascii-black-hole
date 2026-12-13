uniform sampler2D orbits;
uniform sampler2D noiseMap;
uniform vec2 lutSize;
uniform vec2 extent;
uniform vec2 cell;
uniform vec2 resolution;
uniform float clock;
uniform float inclination;
uniform float roll;
uniform float turbulence;
uniform float rangeScale;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
mat2 turn(float a) {
  vec2 cs = vec2(cos(a), sin(a));
  return mat2(cs.x, cs.y, -cs.y, cs.x);
}
float noiseAt(vec2 xy) {
  return textureLod(noiseMap, (xy + 0.5) / 512.0, 0.0).r;
}
float diskRadius(float impact, float phase) {
  vec2 uv = vec2(sqrt(clamp((impact - 0.01) / 11.99, 0.0, 1.0)), phase / TAU);
  vec2 rg = texture2D(orbits, (uv * (lutSize - 1.0) + 0.5) / lutSize).rg;
  return min(30.0, 1.0 / max(0.001, dot(rg, vec2(2.6, 2.6 / 255.0))));
}
vec2 lineAngle(vec2 dir) {
  return vec2(dir.x * dir.x - dir.y * dir.y, 2.0 * dir.x * dir.y);
}

// Backtrace two overlapping, periodically renewed pieces of the orbit.
// The offset in radius transports material inwards. Shear never accumulates.
vec3 advect(float r, vec2 az, float t) {
  float s = t * 3.7 / pow(r + 0.2, 1.5);
  vec2 a = turn(-s + 0.92 * log(r)) * az;
  float x = r + t * (0.038 + 0.025 / r);
  vec2 p = vec2(x * 2.95, x * 4.15) + 2.3 * a;
  float n = noiseAt(p);
  vec2 twist = turn(1.2 * n) * a;
  float eddy = noiseAt(twist * 5.1 + vec2(x * 9.0, 7.4)) - 0.5;
  float plume = n * 0.57 + 0.43 * noiseAt(2.4*p + eddy);
  float w = x + turbulence * (0.093 * (n - 0.5) + 0.044 * eddy
          + 0.013 * (noiseAt(6.5*p + n*2.0) - 0.5));
  float ridge = noiseAt(vec2(w * 25.0, 13.5) + 1.9 * a);
  float lace = noiseAt(vec2(8.3, w * 83.0) + 3.1 * twist + ridge);
  float threads = noiseAt(vec2(w * 198.0, 11.7) + 4.9 * twist + lace);
  float strands = 0.37*ridge + 0.38*lace + 0.25*threads;
  return vec3(plume, strands, w - x);
}
vec3 fluid(float r, vec2 az) {
  float age = fract(clock / 3.2);
  float second = fract(age + 0.5);
  float w = smoothstep(0.0, 0.5, abs(age - 0.5));
  return mix(advect(r, az, (age-0.5)*3.2), advect(r, az, (second-0.5)*3.2), w);
}

// Each intersection returns radiance, temperature and a projected, unoriented tangent.
vec4 disk(float r, vec2 az, float secondary) {
  vec2 grad = vec2(dFdx(r), dFdy(r))/cell;
  if (r > 5.6 || r < 0.93) return vec4(0.0);
  vec3 gas = fluid(r, az);
  float orbital = log(r);
  vec2 twist = turn(1.54*orbital - 0.66*clock) * az;
  float spiral = dot(twist,vec2(0.041,0.029));
  float back = smoothstep(0.15,0.84,az.y);
  float swell = noiseAt(az*2.1 + vec2(2.9*orbital+0.24*clock,31.6));
  float warp = gas.z*1.1 + turbulence*(spiral + 0.055*twist.x*twist.y + 0.11*orbital*(swell-0.5));
  float warped = r + warp;
  vec2 tangent = normalize(vec2(grad.y, -grad.x) + vec2(1e-8, 0.0));
  float shear = noiseAt(az * 7.0 + vec2(33.0 * warped, 1.25 * clock));
  float filament = noiseAt(az * 3.0 + vec2(67.0*warped, 0.73*clock));
  float streak = pow(abs(sin(warped * 94.0 + 1.4 * az.x + 2.2 * shear)), 9.0);
  float strands = gas.y*0.63 + filament*0.22 + 0.15*shear;
  float structure = exp2(2.65*(gas.x - 0.5) + 1.65*(strands - 0.50));
  structure *= 0.80 + 0.56*streak + 0.17*filament;
  float inner = smoothstep(1.05,1.18,warped);
  // Nested eccentric density waves with shallow pitch and a drifting pattern speed.
  float logR = log(max(0.6,warped));
  float wave = logR*33.0 + 0.48*clock + 1.2*twist.x + 1.16*sin(11.3*logR-0.3*clock + az.y);
  float lane = 0.5 + 0.5*cos(wave + 0.23*sin(2.0*wave));
  float braid = 0.5 + 0.5*cos(2.41*wave + 2.3*twist.y);
  float thread = 0.5 + 0.5*cos(5.7*wave - 2.1*twist.x);
  float clumps = smoothstep(0.14,0.84,0.58*swell+0.42*gas.x);
  float lanes = 0.036 + 0.12*clumps + (0.32 + 2.2*clumps)*pow(lane,5.0)
              + 0.76*pow(braid,4.0)*(1.2-clumps) + 0.19*thread;
  lanes += 1.52*exp(-abs(warped-1.16)*32.0);
  float ribbon = noiseAt(vec2(7.1*logR+0.6*twist.y,2.55*twist.x+2.0*az.y));
  lanes *= 0.35 + 2.75*ribbon*ribbon;
  float halo = exp(-abs(warped - 1.27) * 6.0);
  float falloff = exp(-max(0.0, r-1.22) * (1.10 + 0.97*back + 0.24*abs(az.y)));
  float doppler = exp2(-1.24 * az.x / sqrt(r) - 0.12 * az.y);
  float strength = inner * (0.87 + 0.59*halo) * falloff * doppler * lanes;
  strength *= 1.0 - smoothstep(3.55,5.6,r);
  float emission = strength * (0.16 + 0.84*structure);
  float heat = clamp(0.49 + 0.8*(gas.x-0.5) + 0.46*(strands-0.5) - 0.15*az.x
                      - 0.066*(r-1.8), 0.04, 1.0);
  return vec4(emission * mix(1.0, 0.47, secondary), heat, lineAngle(tangent));
}

void main() {
  vec2 screen = (vUv - 0.5) * extent;
  vec2 p = turn(-roll) * screen;
  float b = max(0.0001, length(screen));
  vec2 n = p / b;
  float sn = sin(inclination);
  float phase = atan(sn, -n.y * cos(inclination));
  vec2 az = normalize(vec2(n.x * sn, n.y) + vec2(1e-7,0.0));
  float direct = diskRadius(b, phase);
  float indirect = diskRadius(b, phase + PI);
  vec4 primary = disk(direct, az, 0.0);
  vec4 echo = disk(indirect, -az, 1.0);
  // A quiet, screen-anchored sky. Only disk intersections depend on camera roll.
  vec2 orbit = -lineAngle(screen/b);
  float starlight = 0.00046 + 0.0017*exp(-1.6*abs(b-1.2));
  vec4 sky = vec4(starlight,0.52,orbit);
  float outside = smoothstep(0.998, 1.011, b);
  float foreground = smoothstep(1.06, 1.26, direct) * (1.0 - smoothstep(2.1, 4.8, direct));
  sky.x *= outside;
  echo.x *= 1.0 - 0.82*foreground;
  // Unresolved higher-order images pile up on the critical curve.
  float footprint = length((screen/b)*cell*extent/resolution);
  float width = max(0.007,0.39*footprint);
  float rim = exp(-abs(b-1.002)/width) * (2.2 - 0.84*n.x);
  rim += 0.25 * exp(-abs(b-1.011)*25.0) * (1.0 - 0.6*n.x);
  rim *= (1.0 - 0.88*foreground);
  float radiance = sky.x + primary.x + echo.x + rim;
  float temperature = (sky.x*sky.y + primary.x*primary.y + echo.x*echo.y + rim*0.81)
                    / max(0.0001,radiance);
  vec2 dir = sky.zw * (sky.x + 0.00001) + primary.zw * primary.x + echo.zw * echo.x
             + orbit * rim;
  dir /= max(1e-6, length(dir));
  gl_FragColor = vec4(min(8.0, radiance) / rangeScale, temperature, dir*0.5+0.5);
}
