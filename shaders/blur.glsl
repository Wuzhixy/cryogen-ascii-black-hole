uniform sampler2D source;
uniform vec2 stepUV;
void main() {
  vec2 uv = vUv;
  float value = texture2D(source, uv).r * 0.227027;
  for (int i = 1; i <= 2; ++i) {
    float offset = i == 1 ? 1.384615 : 3.230769;
    float weight = i == 1 ? 0.316216 : 0.070270;
    vec2 delta = stepUV * offset;
    value += (texture2D(source, uv - delta).r + texture2D(source, uv + delta).r) * weight;
  }
  gl_FragColor = vec4(value, 0.0, 0.0, 1.0);
}
