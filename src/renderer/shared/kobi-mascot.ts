/**
 * OpenKobi — motor SVG procedural dos avatares estilo Grok Bot.
 * Silhuetas 3D esculturais (radial/revolved e extrudadas), olhos em cápsula
 * verticais minimalistas, materiais Clay/Vinil/Aurora/Néon e 13 humores animados.
 * `registerKobiGlobal` também alimenta `/kobi.js` servido ao celular (`phone.html`).
 */

export const MOODS: Record<string, string> = {
  idle: 'Normal',
  listen: 'Ouvindo',
  think: 'Pensando',
  talk: 'Falando',
  happy: 'Feliz',
  laugh: 'Rindo',
  love: 'Apaixonado',
  cool: 'Descolado',
  surprised: 'Surpreso',
  angry: 'Bravo',
  cry: 'Triste',
  sleep: 'Dormindo',
  success: 'Sucesso',
};

export const SHAPES: Record<string, string> = {
  mochi: 'Mochi',
  capsule: 'Cápsula',
  orb: 'Esfera',
  pebble: 'Seixo',
  droplet: 'Gota',
  pumpkin: 'Abóbora',
  flower: 'Flor',
  cloud: 'Nuvem',
  hex: 'Prisma',
  star: 'Estrela',
  cat: 'Gatinho',
  bunny: 'Coelho',
};

export const FINISHES: Record<string, string> = {
  clay: 'Clay 3D',
  gloss: 'Vinil 3D',
  aurora: 'Aurora',
  neon: 'Néon',
};

export const EYES: Record<string, string> = {
  pill: 'Cápsula',
  round: 'Redondo',
  oval: 'Oval',
  big: 'Grande',
  visorline: 'Fenda',
  pixel: 'Pixel',
};

export const ACCESSORIES: Record<string, string> = {
  none: 'Nenhum',
  party: 'Festa',
  crown: 'Coroa',
  headphones: 'Fones',
  bow: 'Laço',
  beanie: 'Gorro',
  cap: 'Boné',
  glasses: 'Óculos',
  halo: 'Auréola',
  horns: 'Chifrinhos',
  flower: 'Flor',
  santa: 'Papai Noel',
};

export const BODIES: readonly [string, string, string][] = [
  ['Creme Grok', '#FFF9F0', '#D9CFC1'],
  ['Obsidiana', '#2E344B', '#141724'],
  ['Menta', '#AEF7D4', '#3BB889'],
  ['Céu', '#98E6FF', '#3A8CE6'],
  ['Lavanda', '#DFCFFF', '#865EE6'],
  ['Pêssego', '#FFC8AD', '#E86E58'],
  ['Rosa', '#FFC4E8', '#DE569E'],
  ['Âmbar', '#FFE28C', '#DF8E26'],
  ['Abóbora', '#FF9F4D', '#C95214'],
  ['Ametista', '#5A368E', '#261247'],
  ['Esmeralda', '#246B53', '#0E2E24'],
  ['Carmesim', '#8C273B', '#3E0D17'],
];

export const EYE_COLORS: readonly string[] = [
  '#151822',
  '#FFFFFF',
  '#9BF35A',
  '#5AD8FF',
  '#FF7AC8',
  '#FFD25A',
  '#B78CFF',
  '#FF5A5A',
  '#38E8B0',
];

interface ShapeDef {
  d: string;
  topY: number;
  antX: number;
  faceY: number;
  extrude?: boolean;
  detail?: string;
}

const MOCHI_SHAPE: ShapeDef = {
  d: 'M24,4.5 C34.5,4.5 39.5,11 41.5,21 C43.5,31.5 40.5,43.5 24,43.5 C7.5,43.5 4.5,31.5 6.5,21 C8.5,11 13.5,4.5 24,4.5 Z',
  topY: 4.5,
  antX: 33,
  faceY: 1,
};

const ORB_SHAPE: ShapeDef = {
  d: 'M24,5 C35,5 43,13 43,24 C43,35 35,43 24,43 C13,43 5,35 5,24 C5,13 13,5 24,5 Z',
  topY: 5,
  antX: 33,
  faceY: 0,
};

const PEBBLE_SHAPE: ShapeDef = {
  d: 'M25.5,7 C37.5,7.5 43.5,14.5 42.5,25 C41.5,35.5 33.5,41.5 21.5,41 C9.5,40.5 5,33 5.5,22.5 C6,12 14.5,6.5 25.5,7 Z',
  topY: 7,
  antX: 34,
  faceY: 0,
  extrude: true,
};

const SHAPE_DEFS: Record<string, ShapeDef> = {
  mochi: MOCHI_SHAPE,
  squircle: MOCHI_SHAPE,
  blob: MOCHI_SHAPE,
  capsule: {
    d: 'M24,3.5 C33.5,3.5 39,9.5 39,18.5 L39,29.5 C39,38.5 33.5,44.5 24,44.5 C14.5,44.5 9,38.5 9,29.5 L9,18.5 C9,9.5 14.5,3.5 24,3.5 Z',
    topY: 3.5,
    antX: 31,
    faceY: 0,
  },
  orb: ORB_SHAPE,
  sphere: ORB_SHAPE,
  pebble: PEBBLE_SHAPE,
  tv: PEBBLE_SHAPE,
  droplet: {
    d: 'M24,4 C29.5,4 37,15 41.5,25.5 C44.5,33 39.5,43 24,43 C8.5,43 3.5,33 6.5,25.5 C11,15 18.5,4 24,4 Z',
    topY: 4,
    antX: 30,
    faceY: 3.2,
  },
  pumpkin: {
    d: 'M24,11 C28,9.2 33,9.5 36,11.5 C41.5,14.5 44,21 43,29 C42,37 36.5,42.5 30,42.5 C27.5,42.5 25.5,41.5 24,42.5 C22.5,41.5 20.5,42.5 18,42.5 C11.5,42.5 6,37 5,29 C4,21 6.5,14.5 12,11.5 C15,9.5 20,9.2 24,11 Z',
    topY: 9.5,
    antX: 34,
    faceY: 2.5,
    detail:
      '<path d="M16,11 C12.5,19 12.5,33 16.5,41.5 M32,11 C35.5,19 35.5,33 31.5,41.5" fill="none" stroke="rgba(0,0,0,0.14)" stroke-width="1.3"/><path d="M22.5,11.2 C22.2,6.5 23.5,3.5 27.5,2.8 C28.6,2.6 29,4.2 27.5,5.2 C25.6,6.4 25.5,8.5 25.8,11.2 Z" fill="#5E3A1E"/>',
  },
  flower: {
    d: 'M24,4 C28,4 30.2,6.8 31.2,9.2 C34,8.2 38,9 40,12 C42,15 41.2,19 39.2,21.2 C42.2,22.8 44,26 43,29.5 C42,33 38.5,34.8 35.2,34.8 C35.8,38 34,41.5 30.5,42.5 C27,43.5 24,41.2 24,39.2 C24,41.2 21,43.5 17.5,42.5 C14,41.5 12.2,38 12.8,34.8 C9.5,34.8 6,33 5,29.5 C4,26 5.8,22.8 8.8,21.2 C6.8,19 6,15 8,12 C10,9 14,8.2 16.8,9.2 C17.8,6.8 20,4 24,4 Z',
    topY: 4,
    antX: 34,
    faceY: -0.5,
    extrude: true,
  },
  cloud: {
    d: 'M12.5,39.5 C6.5,39.5 3.5,34.5 4.8,28.5 C5.6,24.8 8.2,22.2 11.2,21 C10.4,15.2 14.8,9.8 20.8,9.8 C23.2,6 29.8,5.8 33.2,10 C39.2,9.8 43.2,14.8 42.2,21 C45.2,23 46,27.5 44.5,32 C43,36.5 39,39.5 33,39.5 Z',
    topY: 6.5,
    antX: 34,
    faceY: 2.2,
    extrude: true,
  },
  hex: {
    d: 'M21.2,4.8 Q24,3.4 26.8,4.8 L39.8,12.2 Q42.5,13.8 42.5,17 L42.5,31 Q42.5,34.2 39.8,35.8 L26.8,43.2 Q24,44.6 21.2,43.2 L8.2,35.8 Q5.5,34.2 5.5,31 L5.5,17 Q5.5,13.8 8.2,12.2 Z',
    topY: 4,
    antX: 34,
    faceY: 0,
    extrude: true,
  },
  star: {
    d: 'M24,3.5 C26.8,3.5 29.2,10.2 31.8,12.2 C34.4,14.2 42.8,14 44.2,17 C45.6,20 39.2,25.5 38.4,28.8 C37.6,32.1 40.8,39.2 38,41.4 C35.2,43.6 27.6,39.2 24,39.2 C20.4,39.2 12.8,43.6 10,41.4 C7.2,39.2 10.4,32.1 9.6,28.8 C8.8,25.5 2.4,20 3.8,17 C5.2,14 13.6,14.2 16.2,12.2 C18.8,10.2 21.2,3.5 24,3.5 Z',
    topY: 3.5,
    antX: 34,
    faceY: 1,
    extrude: true,
  },
  cat: {
    d: 'M24,9 C27.2,9 29.8,7.2 32.5,3.2 C34.2,0.8 38,1.2 39,5 C40,9 40.4,12.2 42.2,16 C44,20 44.5,26.5 42.6,32.5 C40.5,39 34,42.5 24,42.5 C14,42.5 7.5,39 5.4,32.5 C3.5,26.5 4,20 5.8,16 C7.6,12.2 8,9 9,5 C10,1.2 13.8,0.8 15.5,3.2 C18.2,7.2 20.8,9 24,9 Z',
    topY: 9,
    antX: 24,
    faceY: 2.2,
    detail:
      '<path d="M11.8,6.5 C12.5,4.8 14.5,4.8 15.6,6.8 L17.2,10.6 L11.4,11 Z" fill="#FF8FA8" opacity=".36"/><path d="M36.2,6.5 C35.5,4.8 33.5,4.8 32.4,6.8 L30.8,10.6 L36.6,11 Z" fill="#FF8FA8" opacity=".36"/>',
  },
  bunny: {
    d: 'M24,10.5 C25.5,10.5 26.5,8.8 27,3.8 C27.5,-2.5 30.8,-5 33.8,-4.5 C36.8,-4 37.8,1.5 36.6,8.5 C36,12 36.2,14 39,17.2 C42.8,21.5 43.5,28.5 41.2,34.5 C38.8,40.5 32.8,43 24,43 C15.2,43 9.2,40.5 6.8,34.5 C4.5,28.5 5.2,21.5 9,17.2 C11.8,14 12,12 11.4,8.5 C10.2,1.5 11.2,-4 14.2,-4.5 C17.2,-5 20.5,-2.5 21,3.8 C21.5,8.8 22.5,10.5 24,10.5 Z',
    topY: 10.5,
    antX: 24,
    faceY: 4.5,
    detail:
      '<ellipse cx="15" cy="3.2" rx="2.1" ry="5.5" transform="rotate(-7 15 3.2)" fill="#FF8FA8" opacity=".38"/><ellipse cx="33" cy="3.2" rx="2.1" ry="5.5" transform="rotate(7 33 3.2)" fill="#FF8FA8" opacity=".38"/>',
  },
  ghost: {
    d: 'M24,4.5 C35.5,4.5 42.5,12.5 42.5,24.5 L42.5,39.5 C42.5,41.8 39.2,42.6 37.4,40.2 C35.6,37.8 33.4,37.8 31.6,40.2 C29.8,42.6 27.2,42.6 25.4,40.2 C24.5,39 23.5,39 22.6,40.2 C20.8,42.6 18.2,42.6 16.4,40.2 C14.6,37.8 12.4,37.8 10.6,40.2 C8.8,42.6 5.5,41.8 5.5,39.5 L5.5,24.5 C5.5,12.5 12.5,4.5 24,4.5 Z',
    topY: 4.5,
    antX: 33,
    faceY: -1,
  },
  heart: {
    d: 'M24,12.5 C19.5,5 6.5,5 5,16.5 C3.5,27 15.5,36 24,42 C32.5,36 44.5,27 43,16.5 C41.5,5 28.5,5 24,12.5 Z',
    topY: 9,
    antX: 35,
    faceY: -0.5,
  },
};

function safeColor(val: string | undefined, fallback: string): string {
  const s = (val || '').trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s) ? s : fallback;
}

function parseHexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  if (h.length === 3) {
    const [c0 = '0', c1 = '0', c2 = '0'] = h;
    return [parseInt(c0 + c0, 16), parseInt(c1 + c1, 16), parseInt(c2 + c2, 16)];
  }
  return [
    parseInt(h.slice(0, 2), 16) || 0,
    parseInt(h.slice(2, 4), 16) || 0,
    parseInt(h.slice(4, 6), 16) || 0,
  ];
}

function rgbHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const k = 1 - Math.max(0, Math.min(1, amount));
  return rgbHex(r * k, g * k, b * k);
}

function tintHex(hex: string, amount: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const k = Math.max(0, Math.min(1, amount));
  return rgbHex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k);
}

function relLum(hex: string): number {
  const [r = 0, g = 0, b = 0] = parseHexRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const a = relLum(hexA);
  const b = relLum(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function mixHex(a: string, b: string): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  return rgbHex((r1 + r2) / 2, (g1 + g2) / 2, (b1 + b2) / 2);
}

function eyeBase(style: string, col: string, wide = 0): string {
  const lx = 18.4;
  const rx = 29.6;
  const cy = 24;

  if (style === 'round') {
    const r = 3.7 + wide * 0.45;
    return `<circle cx="${lx}" cy="${cy}" r="${r}" fill="${col}"/><circle cx="${rx}" cy="${cy}" r="${r}" fill="${col}"/>`;
  }
  if (style === 'oval') {
    const rw = 2.8 + wide * 0.3;
    const rh = 5.4 + wide * 0.55;
    return `<ellipse cx="${lx}" cy="${cy}" rx="${rw}" ry="${rh}" fill="${col}"/><ellipse cx="${rx}" cy="${cy}" rx="${rw}" ry="${rh}" fill="${col}"/>`;
  }
  if (style === 'big') {
    const r = 4.6 + wide * 0.45;
    return `<circle cx="${lx}" cy="${cy}" r="${r}" fill="${col}"/><circle cx="${rx}" cy="${cy}" r="${r}" fill="${col}"/><circle cx="${lx - 1.4}" cy="${cy - 1.5}" r="1.4" fill="#fff" opacity=".72"/><circle cx="${rx - 1.4}" cy="${cy - 1.5}" r="1.4" fill="#fff" opacity=".72"/>`;
  }
  if (style === 'visorline') {
    const w = 7.4;
    const h = 3.3 + wide * 1.1;
    const y = cy - h / 2;
    return `<rect x="${lx - w / 2}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${col}"/><rect x="${rx - w / 2}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${col}"/>`;
  }
  if (style === 'pixel') {
    const s = 5.4 + wide * 0.7;
    const h = 7 + wide * 0.8;
    const y = cy - h / 2;
    return `<rect x="${lx - s / 2}" y="${y}" width="${s}" height="${h}" rx="1.2" fill="${col}"/><rect x="${rx - s / 2}" y="${y}" width="${s}" height="${h}" rx="1.2" fill="${col}"/>`;
  }
  // Assinatura Grok Bot: pílula vertical alta sólida 3:1
  const w = 4.3 + wide * 0.35;
  const h = 11.4 + wide * 1.6;
  const y = cy - h / 2;
  return `<rect x="${lx - w / 2}" y="${y}" width="${w}" height="${h}" rx="${w / 2}" fill="${col}"/><rect x="${rx - w / 2}" y="${y}" width="${w}" height="${h}" rx="${w / 2}" fill="${col}"/>`;
}

function eyesFor(mood: string, style: string, col: string): string {
  const blush =
    '<ellipse cx="12.2" cy="29.6" rx="2.5" ry="1.35" fill="#FF7FA8" opacity=".32"/><ellipse cx="35.8" cy="29.6" rx="2.5" ry="1.35" fill="#FF7FA8" opacity=".32"/>';

  switch (mood) {
    case 'happy':
      return `<path d="M14.4,24.8 Q18.4,19.2 22.4,24.8" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/><path d="M25.6,24.8 Q29.6,19.2 33.6,24.8" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/>${blush}`;
    case 'laugh':
      return `<path d="M14.6,20.8 L21.4,24 L14.6,27.2" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M33.4,20.8 L26.6,24 L33.4,27.2" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>${blush}<path d="M20,30 Q24,35 28,30 Z" fill="${col}"/>`;
    case 'love':
      return `<path d="M18.4,28.8 C13.5,25.2 13.8,20.2 17.2,20.2 C18.8,20.2 19.6,21.4 19.8,22 C20,21.4 20.8,20.2 22.4,20.2 C25.8,20.2 26.1,25.2 21.2,28.8 L19.8,30 Z" transform="translate(-1.4,0)" fill="#FF4D80"/><path d="M29.6,28.8 C24.7,25.2 25,20.2 28.4,20.2 C30,20.2 30.8,21.4 31,22 C31.2,21.4 32,20.2 33.6,20.2 C37,20.2 37.3,25.2 32.4,28.8 L31,30 Z" transform="translate(-1.4,0)" fill="#FF4D80"/>${blush}`;
    case 'cool':
      return `<rect x="11.2" y="19.5" width="11.6" height="7.4" rx="3.3" fill="#0B0E17" stroke="${col}" stroke-width="1.3"/><rect x="25.2" y="19.5" width="11.6" height="7.4" rx="3.3" fill="#0B0E17" stroke="${col}" stroke-width="1.3"/><path d="M22.6,22.2 H25.4" stroke="${col}" stroke-width="1.5" stroke-linecap="round"/><path d="M13.5,21.4 L17.2,21.4" stroke="#fff" stroke-width="1.2" opacity=".6" stroke-linecap="round"/><path d="M27.5,21.4 L31.2,21.4" stroke="#fff" stroke-width="1.2" opacity=".6" stroke-linecap="round"/>`;
    case 'surprised':
      return `<ellipse cx="18.4" cy="23.8" rx="2.7" ry="6.8" fill="${col}"/><ellipse cx="29.6" cy="23.8" rx="2.7" ry="6.8" fill="${col}"/>`;
    case 'angry':
      return `<path d="M16.2,18.2 L20.6,20.8 L20.6,28.4 C20.6,29.6 19.6,30.4 18.4,30.4 C17.2,30.4 16.2,29.6 16.2,28.4 Z" fill="${col}"/><path d="M31.8,18.2 L27.4,20.8 L27.4,28.4 C27.4,29.6 28.4,30.4 29.6,30.4 C30.8,30.4 31.8,29.6 31.8,28.4 Z" fill="${col}"/>`;
    case 'cry':
      return `<path d="M15.8,21.5 L20.6,19.4 L20.6,27.5 C20.6,28.8 19.6,29.8 18.2,29.8 C16.9,29.8 15.8,28.8 15.8,27.5 Z" fill="${col}"/><path d="M32.2,21.5 L27.4,19.4 L27.4,27.5 C27.4,28.8 28.4,29.8 29.8,29.8 C31.1,29.8 32.2,28.8 32.2,27.5 Z" fill="${col}"/><ellipse cx="14.5" cy="30.5" rx="1.6" ry="2.7" fill="#46C7FF" class="kb-tear"/><ellipse cx="33.5" cy="30.5" rx="1.6" ry="2.7" fill="#46C7FF" class="kb-tear"/>`;
    case 'sleep':
      return `<path d="M14.4,24 Q18.4,27.6 22.4,24" fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round"/><path d="M25.6,24 Q29.6,27.6 33.6,24" fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round"/><text x="36.5" y="15.5" font-size="7.5" font-weight="800" fill="#5AD8FF" opacity=".92" class="kb-zz">z</text><text x="41.5" y="10.5" font-size="5.5" font-weight="800" fill="#9BF35A" opacity=".88" class="kb-zz">z</text>`;
    case 'think':
      return `<g transform="translate(1.4,-1.2)"><rect x="16.2" y="18.2" width="4.4" height="11.2" rx="2.2" fill="${col}"/><rect x="27.4" y="21.4" width="4.4" height="6.8" rx="2.2" fill="${col}"/></g>`;
    case 'listen':
      return `${eyeBase(style, col, 1.3)}`;
    case 'talk':
      return `${eyeBase(style, col, 0.25)}<rect class="kb-mouth" x="20.2" y="32.2" width="7.6" height="3.1" rx="1.55" fill="${col}"/>`;
    case 'success':
      return `<path d="M18.4,18.2 L20,22.2 L24,23.8 L20,25.4 L18.4,29.4 L16.8,25.4 L12.8,23.8 L16.8,22.2 Z" fill="${col}"/><path d="M29.6,18.2 L31.2,22.2 L35.2,23.8 L31.2,25.4 L29.6,29.4 L28,25.4 L24,23.8 L28,22.2 Z" fill="${col}"/>${blush}`;
    default:
      return `${eyeBase(style, col)}${blush}`;
  }
}

function moodAura(mood: string, eyeCol: string): string {
  if (mood === 'think') {
    return `<g class="kb-orbit" opacity=".92"><circle cx="24" cy="0.5" r="1.7" fill="${eyeCol}"/><circle cx="47.5" cy="24" r="1.9" fill="#5AD8FF"/><circle cx="0.5" cy="24" r="1.4" fill="${eyeCol}" opacity=".75"/></g>`;
  }
  if (mood === 'listen') {
    return `<g class="kb-listen"><path d="M2.2,18 Q-1,24 2.2,30" fill="none" stroke="${eyeCol}" stroke-width="2" stroke-linecap="round" class="kb-wave"/><path d="M45.8,18 Q49,24 45.8,30" fill="none" stroke="${eyeCol}" stroke-width="2" stroke-linecap="round" class="kb-wave"/><path d="M-1,14.5 Q-5,24 -1,33.5" fill="none" stroke="${eyeCol}" stroke-width="1.5" stroke-linecap="round" class="kb-wave kb-w2" opacity=".6"/><path d="M49,14.5 Q53,24 49,33.5" fill="none" stroke="${eyeCol}" stroke-width="1.5" stroke-linecap="round" class="kb-wave kb-w2" opacity=".6"/></g>`;
  }
  if (mood === 'love') {
    return `<path class="kb-zz" d="M41.5,9.5 C40,8.2 38.5,8.2 38,9.5 C37.5,8.2 36,8.2 34.5,9.5 C33.5,10.5 34.5,12.5 38,14.5 C41.5,12.5 42.5,10.5 41.5,9.5 Z" transform="scale(.62) translate(33,-1)" fill="#FF4D80" opacity=".9"/>`;
  }
  if (mood === 'success') {
    return `<circle cx="44.5" cy="7.5" r="1.7" fill="#FFD25A" class="kb-pulse"/><circle cx="4" cy="9" r="1.3" fill="${eyeCol}" class="kb-pulse"/>`;
  }
  return '';
}

function accessory(type: string, topY: number, faceY: number, shape: string): string {
  const dyTop = topY - 4.5;
  const hatScale = shape === 'bunny' ? 'translate(24,0) scale(.82) translate(-24,0)' : '';
  const topTf = `transform="translate(0,${dyTop}) ${hatScale}"`;
  switch (type) {
    case 'party':
      return `<g ${topTf}><polygon points="18,4 24,-6.5 30,4" fill="#FF7AC8" stroke="#FFD25A" stroke-width="1.2" stroke-linejoin="round"/><circle cx="24" cy="-6.5" r="2.2" fill="#FFD25A"/><line x1="20" y1="1" x2="28" y2="1" stroke="#5AD8FF" stroke-width="1.4"/></g>`;
    case 'crown':
      return `<g ${topTf}><path d="M16,4.5 L17,-4 L21,0 L24,-5.5 L27,0 L31,-4 L32,4.5 Z" fill="#FFD25A" stroke="#E09B1B" stroke-width="1" stroke-linejoin="round"/><circle cx="24" cy="-5.5" r="1.4" fill="#FF5A8A"/></g>`;
    case 'headphones':
      return `<g transform="translate(0,${faceY * 0.4})"><path d="M5,21 C5,7 43,7 43,21" fill="none" stroke="#2D3348" stroke-width="3.2" stroke-linecap="round"/><rect x="1.8" y="17.5" width="4.5" height="11" rx="2.25" fill="#FF7AC8"/><rect x="41.7" y="17.5" width="4.5" height="11" rx="2.25" fill="#FF7AC8"/></g>`;
    case 'bow':
      return `<g transform="translate(0,${dyTop * 0.6})"><path d="M35,6.5 L41,3 L41,10 Z M35,6.5 L29,3 L29,10 Z" fill="#FF7AC8"/><circle cx="35" cy="6.5" r="1.9" fill="#FFB3DE"/></g>`;
    case 'beanie':
      return `<g ${topTf}><path d="M11,5.5 C13,-5 35,-5 37,5.5 Z" fill="#FF6B6B"/><rect x="10" y="3" width="28" height="4" rx="2" fill="#E05050"/><circle cx="24" cy="-3.8" r="2.4" fill="#fff"/></g>`;
    case 'cap':
      return `<g ${topTf}><path d="M13,5 C14,-3.5 34,-3.5 35,5 Z" fill="#5AD8FF"/><path d="M24,3.8 L42,3.8 C42,6 34,6.2 24,5.2 Z" fill="#3B8AE8"/></g>`;
    case 'glasses':
      return `<g transform="translate(0,${faceY})"><circle cx="18.4" cy="24" r="5.3" fill="rgba(255,255,255,.06)" stroke="#FFD25A" stroke-width="1.5"/><circle cx="29.6" cy="24" r="5.3" fill="rgba(255,255,255,.06)" stroke="#FFD25A" stroke-width="1.5"/><line x1="23.7" y1="24" x2="24.3" y2="24" stroke="#FFD25A" stroke-width="1.5"/></g>`;
    case 'halo':
      return `<g ${topTf}><ellipse cx="24" cy="-2.5" rx="9.5" ry="2.5" fill="none" stroke="#FFD25A" stroke-width="1.8" opacity=".95"/></g>`;
    case 'horns':
      return `<g ${topTf}><path d="M14,5 C10.5,0 11,-5 14,-4.5 C15.5,-2 16.5,2 17.5,4.5 Z" fill="#FF5A5A"/><path d="M34,5 C37.5,0 37,-5 34,-4.5 C32.5,-2 31.5,2 30.5,4.5 Z" fill="#FF5A5A"/></g>`;
    case 'flower':
      return `<g ${topTf}><circle cx="13" cy="3.5" r="2" fill="#FF7AC8"/><circle cx="16.5" cy="5" r="2" fill="#FF7AC8"/><circle cx="14.5" cy="8" r="2" fill="#FF7AC8"/><circle cx="11" cy="6.5" r="2" fill="#FF7AC8"/><circle cx="13.8" cy="5.7" r="1.7" fill="#FFD25A"/></g>`;
    case 'santa':
      return `<g ${topTf}><path d="M11,4.5 C14,-4.5 30,-5.5 35,1.5 L38,5.5 L34,6.5 L32,2.5 C26,-0.5 17,1.5 13,4.5 Z" fill="#FF4D4D"/><rect x="10" y="3" width="26" height="3.6" rx="1.8" fill="#fff"/><circle cx="37.5" cy="5.7" r="2.2" fill="#fff"/></g>`;
    default:
      return '';
  }
}

export interface KobiOpts {
  shape?: string;
  finish?: string;
  body?: string;
  body2?: string;
  visor?: string;
  eye?: string;
  eyeStyle?: string;
  accessory?: string;
  antenna?: boolean;
  size?: number;
  mood?: string;
  uid?: string;
  blink?: boolean;
}

/** Gera o `<svg class="kobi ...">` completo em estilo Grok Bot. */
export function svg(opts: KobiOpts = {}): string {
  const shapeKey = opts.shape && SHAPE_DEFS[opts.shape] ? opts.shape : 'mochi';
  const shapeDef = SHAPE_DEFS[shapeKey] ?? MOCHI_SHAPE;
  const finish = opts.finish && FINISHES[opts.finish] ? opts.finish : 'clay';
  const body = safeColor(opts.body, '#FFF9F0');
  const body2 = safeColor(opts.body2, '#D9CFC1');
  const eyeCol = safeColor(opts.eye, '#151822');
  const eyeStyle = opts.eyeStyle || 'pill';
  const acc = opts.accessory || 'none';
  const ant = opts.antenna === true;
  const size = opts.size || 28;
  const mood = opts.mood || 'idle';
  const u = (opts.uid || 'k' + Math.random().toString(36).slice(2, 6)).replace(
    /[^a-zA-Z0-9_-]/g,
    '',
  );
  const blink =
    opts.blink && ['idle', 'listen', 'talk', 'think', 'angry'].includes(mood) ? ' kb-blink' : '';

  const isNeon = finish === 'neon';
  const isGloss = finish === 'gloss';
  const isAurora = finish === 'aurora';

  const bodyHi = tintHex(body, 0.34);
  const bodyShade = shadeHex(body2, 0.24);
  const extrudeColor = isNeon ? '#080A12' : shadeHex(body2, 0.34);

  const midBody = isNeon ? '#111420' : mixHex(body, body2);
  const darkSurface = relLum(midBody) < 0.35;
  const lowContrast = contrastRatio(eyeCol, midBody) < 2.2;

  const bodyFill = isNeon
    ? `url(#${u}n)`
    : isAurora
      ? `url(#${u}au)`
      : `url(#${u}b)`;

  const extrudeMarkup = shapeDef.extrude
    ? `<path d="${shapeDef.d}" transform="translate(0,2.4)" fill="${extrudeColor}" opacity=".92"/>`
    : '';

  const surfaceLighting = isGloss
    ? `<ellipse cx="16.5" cy="12" rx="7.2" ry="3.2" transform="rotate(-24 16.5 12)" fill="#fff" opacity=".62"/><circle cx="11.2" cy="18" r="1.4" fill="#fff" opacity=".68"/>`
    : `<ellipse cx="22" cy="10" rx="16" ry="7" fill="url(#${u}hi)" opacity="${isAurora ? '.38' : '.42'}"/>`;

  const rimBounce = `<ellipse cx="25" cy="41.5" rx="17" ry="4.5" fill="#fff" opacity="${isNeon ? '.18' : '.16'}"/>`;

  const outerRim = isNeon
    ? `<path d="${shapeDef.d}" fill="none" stroke="url(#${u}ns)" stroke-width="2.2" opacity=".95"/><path d="${shapeDef.d}" fill="none" stroke="${eyeCol}" stroke-width=".8" opacity=".45"/>`
    : darkSurface
      ? `<path d="${shapeDef.d}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>`
      : '';

  const antMarkup =
    ant && shapeKey !== 'cat' && shapeKey !== 'bunny' && shapeKey !== 'pumpkin'
      ? `<g class="kb-ant" transform="translate(${shapeDef.antX},${shapeDef.topY})"><line x1="0" y1="1.5" x2="2.6" y2="-4.2" stroke="${isNeon ? eyeCol : body2}" stroke-width="2" stroke-linecap="round"/><circle cx="3" cy="-4.9" r="2.5" fill="${eyeCol}"/><circle cx="2.3" cy="-5.5" r=".8" fill="#fff" opacity=".65"/></g>`
      : '';

  const socketStyle = lowContrast
    ? ` style="filter:drop-shadow(0 0 1px rgba(10,12,20,.92)) drop-shadow(0 0 1.8px rgba(10,12,20,.65))"`
    : isNeon
      ? ` style="filter:drop-shadow(0 0 2px ${eyeCol}66)"`
      : '';

  const faceHtml = `<g transform="translate(0,${shapeDef.faceY})"><g class="kb-eyes" data-eyes><g class="kb-eyein${blink}"${socketStyle}>${eyesFor(mood, eyeStyle, eyeCol)}</g></g></g>`;

  return `<svg class="kobi kb-${mood} kb-sh-${shapeKey} kb-fn-${finish}" width="${size}" height="${size}" viewBox="-2 -4 52 52" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="${u}b" cx="35%" cy="24%" r="76%" fx="30%" fy="18%">
        <stop offset="0" stop-color="${bodyHi}"/>
        <stop offset=".48" stop-color="${body}"/>
        <stop offset=".86" stop-color="${body2}"/>
        <stop offset="1" stop-color="${bodyShade}"/>
      </radialGradient>
      <linearGradient id="${u}au" x1=".1" y1="0" x2=".9" y2="1">
        <stop offset="0" stop-color="${bodyHi}"/>
        <stop offset=".42" stop-color="${body}"/>
        <stop offset=".74" stop-color="${mixHex(body2, '#B78CFF')}"/>
        <stop offset="1" stop-color="${mixHex(body2, '#5AD8FF')}"/>
      </linearGradient>
      <radialGradient id="${u}n" cx="38%" cy="28%" r="72%">
        <stop offset="0" stop-color="#22283E"/>
        <stop offset="1" stop-color="#0B0E17"/>
      </radialGradient>
      <linearGradient id="${u}ns" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${eyeCol}"/><stop offset="1" stop-color="${body}"/></linearGradient>
      <linearGradient id="${u}hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <clipPath id="${u}c"><path d="${shapeDef.d}"/></clipPath>
    </defs>
    <g class="kb-bodyg">
      ${moodAura(mood, eyeCol)}
      ${antMarkup}
      ${extrudeMarkup}
      <path d="${shapeDef.d}" fill="${bodyFill}"/>
      <g clip-path="url(#${u}c)">
        ${surfaceLighting}
        ${rimBounce}
        ${shapeDef.detail || ''}
      </g>
      ${outerRim}
      ${faceHtml}
      ${accessory(acc, shapeDef.topY, shapeDef.faceY, shapeKey)}
    </g>
  </svg>`;
}

const KOBI_CSS = `
  .kobi { overflow: visible; display: block; }
  .kobi .kb-eyes { transition: transform .12s cubic-bezier(.22,1,.36,1); }
  .kobi .kb-blink { transform-origin: center; transform-box: fill-box; }
  .kobi.kb-blinknow .kb-blink { animation: kbBlink .28s ease-in-out; }
  @keyframes kbBlink { 0%,100%{ transform:scaleY(1) } 50%{ transform:scaleY(.08) } }
  .kobi .kb-pulse { animation: kbPulse 1.2s ease-in-out infinite; }
  @keyframes kbPulse { 50%{ opacity:.35; transform:scale(1.15); } }
  .kobi .kb-wave { animation: kbWave 1.1s ease-in-out infinite; }
  .kobi .kb-w2 { animation-delay:.28s; }
  @keyframes kbWave { 0%,100%{ opacity:.32 } 50%{ opacity:1 } }
  .kobi .kb-orbit { transform-origin: 24px 24px; animation: kbOrbit 4.2s linear infinite; }
  @keyframes kbOrbit { to { transform: rotate(360deg); } }
  .kobi.kb-talk .kb-mouth { animation: kbTalk .26s infinite alternate; transform-origin: center; transform-box: fill-box; }
  @keyframes kbTalk { from{ transform: scaleY(.55) scaleX(.9) } to{ transform: scaleY(1.35) scaleX(1.06) } }
  .kobi.kb-laugh .kb-bodyg, .kobi.kb-happy .kb-bodyg, .kobi.kb-success .kb-bodyg { animation: kbBounce .52s ease-in-out 3; transform-origin: 50% 95%; transform-box: fill-box; }
  @keyframes kbBounce { 50%{ transform: translateY(-2.4px) scale(1.03, .98); } }
  .kobi.kb-angry .kb-bodyg { animation: kbShake .12s 6; }
  @keyframes kbShake { 50%{ transform: translateX(.9px); } }
  .kobi.kb-surprised .kb-bodyg { animation: kbPop .32s ease; transform-origin: 50% 90%; transform-box: fill-box; }
  @keyframes kbPop { 50%{ transform: scale(1.09); } }
  .kobi .kb-zz { animation: kbZz 2.1s infinite; }
  @keyframes kbZz { 0%{opacity:0;transform:translate(0,1px)} 45%{opacity:1} 100%{opacity:0;transform:translate(3px,-5px)} }
  .kobi .kb-tear { animation: kbTear 1.8s ease-in infinite; }
  @keyframes kbTear { 0%{opacity:0;transform:translateY(-1px)} 35%{opacity:1} 100%{opacity:0;transform:translateY(3.5px)} }
  .kb-noanim .kobi * { animation: none !important; }`;

let pageInstalled = false;

/** Instala o `<style id="kobi-css">` e o timer de piscada uma única vez na página. */
export function installKobiPage(): void {
  if (pageInstalled || typeof document === 'undefined') return;
  pageInstalled = true;
  const st = document.createElement('style');
  st.id = 'kobi-css';
  st.textContent = KOBI_CSS;
  document.head.appendChild(st);
  setInterval(() => {
    document.querySelectorAll('.kobi .kb-blink').forEach((g) => {
      const s = g.closest('.kobi');
      if (!s || document.body.classList.contains('kb-noanim') || Math.random() > 0.35) return;
      s.classList.add('kb-blinknow');
      setTimeout(() => s.classList.remove('kb-blinknow'), 300);
    });
  }, 2400);
}

/** Faz os olhos dentro de `root` olharem na direção `(dx, dy)` com suavização. */
export function lookAt(
  root: ParentNode | null | undefined,
  dx: number,
  dy: number,
  intensity?: number,
): void {
  if (!root || !root.querySelectorAll) return;
  const k = intensity === undefined ? 1 : intensity;
  root.querySelectorAll('[data-eyes]').forEach((g) => {
    const el = g as HTMLElement;
    if (k <= 0) {
      el.style.transform = '';
      return;
    }
    const max = 2.8 * k;
    const len = Math.hypot(dx, dy) || 1;
    const d = Math.min(len, 180) / 180;
    const ox = (dx / len) * max * d;
    const oy = (dy / len) * max * d * 0.72;
    el.style.transform = `translate(${ox.toFixed(2)}px,${oy.toFixed(2)}px)`;
  });
}

export const KOBI = {
  svg,
  lookAt,
  MOODS,
  SHAPES,
  FINISHES,
  EYES,
  ACCESSORIES,
  BODIES,
  EYE_COLORS,
};

declare global {
  interface Window {
    KOBI?: typeof KOBI;
  }
}

/** Como o `kobi.js` original: ao carregar a página, instala o CSS/piscada e se registra em `window.KOBI`. */
export function registerKobiGlobal(): void {
  installKobiPage();
  if (typeof window !== 'undefined') window.KOBI = KOBI;
}
