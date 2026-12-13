import { DataTexture, RedFormat, RGBAFormat, RepeatWrapping, LinearFilter, LinearMipmapNearestFilter } from './vendor/three.module.js';

// A 3 × 5 bitmap face, ordered bottom-up on upload. Each digit is one row.
const face = {
  '.':'00002', ',':'00024', ':':'02020', '-':'00700', '+':'02720', '=':'07070',
  '|':'22222', '/':'11244', '\\':'44211', '~':'00360', '1':'26227', '#':'57575',
  '%':'51245', H:'55755', I:'72227', X:'55255', x:'00525'
};
// Each group of eight is a left-to-right tonal ramp, from faint dust to
// the luminous core. Most local variations are parallel to the streamline.
const ramps = ['..--~=+#','.,-~/xX#',',///xX%#',':||/I1H#',':|||I1H#',':||\\I1H#',',\\\\\\xX%#','.,-~\\xX#'];
const glyphs = [...ramps.join('')].map(key => face[key]);
const tileSize = 32;
const side = tileSize * 16;
const clamp = x => Math.max(0, Math.min(1, x));

function nib(x, y, index) {
  const angle = (index % 16) * Math.PI / 16;
  const weight = Math.floor(index / 16) / 7;
  const along = x * Math.cos(angle) + y * Math.sin(angle);
  const across = y * Math.cos(angle) - x * Math.sin(angle);
  const taper = clamp(1 - Math.abs(along)*1.55);
  const width = (0.060 + 0.077*weight) * (0.69 + 0.46*taper);
  const middle = clamp(0.5 + (width - Math.abs(across)) / 0.091);
  const edge = clamp(0.5 + (0.24 + weight*0.25 - Math.abs(along)) / 0.081);
  const flank = clamp(0.5 + (0.081*weight - Math.abs(Math.abs(across)-0.316)) / 0.068);
  const serif = clamp(0.5 + (0.086 - Math.abs(along)) / 0.06) * weight**4;
  return Math.max(middle*edge, flank*edge*weight, serif);
}
function bitmap(x, y, index) {
  const row = glyphs[index][4 - Math.floor(y * 5)];
  return Number(row) & (4 >> Math.floor(x * 3)) ? 1 : 0;
}
export function makeAtlas() {
  const pixels = new Uint8Array(side*tileSize*12*4);
  const areas = new Uint8Array(192*4);
  const origin = index => ((index%16) + Math.floor(index/16)*side)*tileSize;
  for (let i=0; i<192; ++i) {
    let area = 0;
    for (let y=0; y<tileSize; ++y) {
      for (let x=0; x<tileSize; ++x) {
        const u = (x+0.5)/tileSize;
        const v = (y+0.5)/tileSize;
        const value = i<128 ? nib(u-0.5,v-0.5,i) : bitmap(u,v,i-128);
        const dest = (origin(i) + y*side + x)*4;
        pixels[dest] = Math.round(value*255);
        area += value;
      }
    }
    areas[i*4] = Math.round(area*255/(tileSize*tileSize));
  }
  // Pack each pen stroke with its three interpolation neighbours. A single
  // filtered texture fetch then covers two angles and two weights.
  for (let i=0; i<128; ++i) {
    const next = (i & 112) + ((i+1) % 16);
    const heavier = i<112 ? 16 : 0;
    const neighbours = [next, i+heavier, next+heavier];
    for (const [channel,other] of neighbours.entries()) {
      areas[i*4+channel+1] = areas[other*4];
      for (let y=0; y<tileSize; ++y) {
        for (let x=0; x<tileSize; ++x) {
          const offset = y*side+x;
          pixels[(origin(i)+offset)*4+channel+1] = pixels[(origin(other)+offset)*4];
        }
      }
    }
  }
  const atlas = new DataTexture(pixels, side, tileSize*12, RGBAFormat);
  const coverage = new DataTexture(areas,16,12,RGBAFormat);
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapNearestFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  coverage.needsUpdate = true;
  return { atlas, coverage };
}
export function makeNoise() {
  let seed = 9067182;
  const bytes = new Uint8Array(512*512);
  for (let i=0; i<bytes.length; ++i) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    bytes[i] = seed & 255;
  }
  const map = new DataTexture(bytes,512,512,RedFormat);
  map.minFilter = map.magFilter = LinearFilter;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.needsUpdate = true;
  return map;
}
