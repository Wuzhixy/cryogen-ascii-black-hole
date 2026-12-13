uniform sampler2D field;
uniform sampler2D glow;
uniform sampler2D coverage;
layout(location=0) out vec4 cellColor;
layout(location=1) out vec4 cellTraits;
uniform vec2 extent;
uniform vec2 resolution;
uniform vec2 cell;
uniform vec3 palette[6];
uniform float clock;
uniform float rangeScale;
uniform float exposure;
uniform float direction;

float hash(vec2 p) {
  vec3 p3 = fract(p.xyx * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 chroma(float y, float heat) {
  y = clamp(y + (heat-0.52)*0.16*smoothstep(0.0,0.28,y)*(1.0-smoothstep(0.6,1.0,y)),0.0,1.0);
  vec3 c = mix(palette[0], palette[1], clamp(y / 0.14,0.0,1.0));
  c = mix(c, palette[2], clamp((y-0.14)/0.21, 0.0,1.0));
  c = mix(c, palette[3], clamp((y-0.35)/0.255,0.0,1.0));
  c = mix(c, palette[4], clamp((y-0.605)/0.195,0.0,1.0));
  c = mix(c, palette[5], clamp((y-0.8)/0.20,0.0,1.0));
  return c;
}
float starGroup(vec2 p, float freq, float threshold, float size) {
  vec2 pos = p*freq;
  vec2 id = floor(pos);
  float seed = hash(id+81.72);
  vec2 center = 0.17 + 0.66*vec2(hash(id+9.1),hash(id-12.9));
  vec2 delta = abs(fract(pos) - center) / size;
  float d = length(delta);
  float shine = exp(-d*d*2.9) + 0.095*exp(-d*0.98);
  float beams = exp(-min(delta.x,delta.y)*6.0 - d*0.76);
  float pulse = 0.84 + 0.16*sin(clock*2.3 + seed*631.0);
  return step(threshold,seed) * (shine + 0.28*beams) * pulse;
}
void main() {
  vec2 id = floor(gl_FragCoord.xy);
  vec2 uv = (id + 0.5)*cell/resolution;
  vec2 p = (uv-0.5)*extent;
  float b = length(p);
  // Integrate across the glyph footprint. A very thin arc can pass
  // between cell centres, especially at the enlarged display setting.
  vec2 d = 0.28*cell/resolution;
  vec4 scene = texture2D(field,uv)*0.36;
  scene += (texture2D(field,uv+d) + texture2D(field,uv-d)
          + texture2D(field,uv+vec2(d.x,-d.y)) + texture2D(field,uv+vec2(-d.x,d.y)))*0.16;
  float energy = scene.r * rangeScale;
  float diffuse = texture2D(glow,uv).r * rangeScale;
  // Direction is stored in double-angle space so opposite tangents interpolate.
  vec2 tangent = scene.ba*2.0 - 1.0;
  float angle = 0.5*atan(tangent.y,tangent.x + 1e-7);
  float jitter = hash(id+57.4);
  float skyMask = smoothstep(1.04,1.38,b);
  vec2 sky = (uv - 0.5) * vec2(resolution.x/resolution.y,1.0) * 4.7 + 4.61;
  float stars = starGroup(sky, 6.4, 0.971, 0.083)*0.55;
  float spark = (stars + 0.078*pow(jitter,660.0)) * skyMask;
  float local = energy + 0.118 * diffuse * max(skyMask,smoothstep(0.0,0.07,energy)) + spark;
  float y = 1.0 - exp(-exposure * pow(max(local,0.0),0.71));
  float visibility = max(skyMask, smoothstep(0.0,0.014,local));
  vec3 color = chroma(y,mix(0.52,scene.g,smoothstep(0.0,0.018,energy))) * mix(0.03,1.0,visibility);
  color = mix(color, palette[5], 0.41*smoothstep(0.16,1.12,spark));
  float offset = (jitter-0.5)*3.14159265;
  float delta = mod(angle-offset+1.57079633,3.14159265)-1.57079633;
  angle = offset + delta*direction;
  float theta = atan(sin(angle)*cell.x,cos(angle)*cell.y);
  float orientation = mod(theta*5.09295818,16.0);
  float luminance = dot(color,vec3(0.2126,0.7152,0.0722));
  float density = clamp(sqrt(luminance)*0.98,0.0,1.0);
  float weight = clamp(density*7.2-0.24,0.0,7.0);
  ivec2 tile = ivec2(orientation,weight);
  vec2 fraction = vec2(smoothstep(0.0,1.0,fract(orientation)),fract(weight));
  float sector = mod(floor(orientation*0.5+0.5),8.0);
  float level = floor(weight+0.5);
  float code = 8.0*sector + level;
  ivec2 symbol = ivec2(mod(code,16.0), 8.0+floor(code/16.0));
  // Change glyphs on tonal contours, with a soft hand-off at quantization edges.
  float lock = 1.0-smoothstep(0.22,0.5,abs(weight-level));
  lock *= 1.0-smoothstep(0.18,0.5,abs(fract(orientation*0.5+0.5)-0.5));
  float cadence = mod(id.x+id.y*2.0,3.0);
  float emphasis = mix(0.15,0.95,step(1.5,cadence));
  float literal = mix(1.0,emphasis*lock,direction);
  vec4 area = texelFetch(coverage,tile,0);
  vec2 widths = mix(area.rb,area.ga,fraction.x);
  float covered = mix(mix(widths.x,widths.y,fraction.y),texelFetch(coverage,symbol,0).r,literal);
  float compensation = min(2.5,0.86/pow(max(0.13,covered),0.76));
  vec3 tint = color * compensation;
  tint /= max(1.0,max(tint.r,max(tint.g,tint.b)));
  cellColor = vec4(tint,float(tile.y*16+tile.x)/255.0);
  cellTraits = vec4(fraction,literal,float(symbol.y*16+symbol.x)/255.0);
}
