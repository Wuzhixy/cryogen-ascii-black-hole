uniform sampler2D cells;
uniform sampler2D traits;
uniform sampler2D atlas;
uniform sampler2D field;
uniform vec2 cell;
uniform float blend;
uniform float glyphScale;
uniform float rangeScale;
uniform float exposure;
uniform vec3 palette[6];

vec4 lookup(float index, vec2 point) {
  float tile = round(index*255.0);
  vec2 origin = vec2(mod(tile,16.0),floor(tile/16.0));
  // Prefilter only the 2 × 4 grid so narrow strokes land between adjacent pixels.
  float inset = cell.x < 3.0 ? 0.125 : 0.015625;
  float lod = cell.x < 3.0 ? 3.0 : 0.0;
  return textureLod(atlas,(origin + clamp(point,inset,1.0-inset))/vec2(16.0,12.0),lod);
}
vec3 characters() {
  vec2 grid = gl_FragCoord.xy/cell;
  ivec2 id = ivec2(grid);
  vec4 props = texelFetch(cells,id,0);
  vec4 pen = texelFetch(traits,id,0);
  vec2 p = (fract(grid)-0.5)/glyphScale + 0.5;
  if (any(greaterThan(abs(p-0.5),vec2(0.5)))) return vec3(0.0);
  vec4 masks = lookup(props.a,p);
  vec2 widths = mix(masks.rb,masks.ga,pen.x);
  float ink = mix(widths.x,widths.y,pen.y);
  float letter = lookup(pen.a,p).r;
  return props.rgb * mix(ink,letter,pen.z);
}
vec3 flowColor(float power) {
  float t = 1.0 - exp(-exposure*pow(power,0.71));
  vec3 c = mix(palette[0],palette[1],clamp(t/0.14,0.0,1.0));
  c = mix(c,palette[2],clamp((t-0.14)/0.21,0.0,1.0));
  c = mix(c,palette[3],clamp((t-0.35)/0.255,0.0,1.0));
  c = mix(c,palette[4],clamp((t-0.605)/0.195,0.0,1.0));
  return mix(c,palette[5],clamp((t-0.8)/0.2,0.0,1.0));
}
void main() {
  vec3 rgb = characters();
  if (blend < 1.0) rgb = mix(flowColor(texture2D(field,vUv).r*rangeScale),rgb,blend);
  gl_FragColor = vec4(rgb,1.0);
}
