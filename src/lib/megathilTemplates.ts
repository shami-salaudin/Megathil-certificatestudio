import type { CertElement, CertTemplate, StudentRow } from '../types/cert';

export const MEGATHIL_ASSETS = {
  bg: '/assets/cert/bg.jpg',
  megathil: '/assets/cert/megathil.png',
  egs: '/assets/cert/egs.png',
  sign: '/assets/cert/sign.png',
};

export function createBlankTemplate(id = `tpl-${Date.now()}`): CertTemplate {
  return {
    id,
    v: 2,
    name: 'Untitled design',
    W: 2000,
    H: 1414,
    mmW: 297,
    mmH: 210,
    bgColor: '#ffffff',
    bg: null,
    bg2: '',
    bgAngle: 90,
    bgOp: 1,
    border: { style: 'none', color: '#b8892b', w: 12, inset: 60, gap: 30 },
    els: [],
    assets: {},
    fonts: [],
    n: 0,
  };
}

export function addTemplateAsset(T: CertTemplate, url: string): string {
  for (const k of Object.keys(T.assets)) {
    if (T.assets[k] === url) return k;
  }
  const k = 'a' + (++T.n);
  T.assets[k] = url;
  return k;
}

function mkText(
  T: CertTemplate,
  text: string,
  x: number,
  y: number,
  w: number,
  size: number,
  o?: Partial<CertElement>
): CertElement {
  const e: CertElement = {
    id: 'e' + (++T.n),
    type: 'text',
    label: text.replace(/[*^~{}]/g, '').slice(0, 26) || 'Text',
    text,
    x,
    y,
    w,
    size,
    font: 'Lora',
    weight: '400',
    italic: false,
    underline: false,
    upper: false,
    color: '#222222',
    align: 'center',
    lh: 1.25,
    ls: 0,
    wrap: true,
    va: 'top',
    opacity: 1,
    rot: 0,
    ...(o || {}),
  };
  T.els.push(e);
  return e;
}

function mkImage(
  T: CertTemplate,
  src: string,
  x: number,
  y: number,
  w: number,
  h: number,
  o?: Partial<CertElement>
): CertElement {
  const e: CertElement = {
    id: 'e' + (++T.n),
    type: 'image',
    label: o?.label || 'Image',
    src,
    x,
    y,
    w,
    h,
    fit: 'contain',
    opacity: 1,
    rot: 0,
    ...(o || {}),
  };
  T.els.push(e);
  return e;
}

function mkShape(
  T: CertTemplate,
  x: number,
  y: number,
  w: number,
  h: number,
  o?: Partial<CertElement>
): CertElement {
  const e: CertElement = {
    id: 'e' + (++T.n),
    type: 'shape',
    label: o?.label || 'Shape',
    kind: 'rect',
    x,
    y,
    w,
    h,
    fill: '#1b2a47',
    fillOn: true,
    radius: 0,
    sw: 0,
    stroke: '#000000',
    opacity: 1,
    rot: 0,
    ...(o || {}),
  };
  T.els.push(e);
  return e;
}

function mkLine(
  T: CertTemplate,
  x: number,
  y: number,
  w: number,
  th: number,
  color: string,
  o?: Partial<CertElement>
): CertElement {
  const e: CertElement = {
    id: 'e' + (++T.n),
    type: 'line',
    label: 'Divider Line',
    x,
    y,
    w,
    th,
    color,
    dash: 'solid',
    opacity: 1,
    rot: 0,
    ...(o || {}),
  };
  T.els.push(e);
  return e;
}

function mkQR(
  T: CertTemplate,
  x: number,
  y: number,
  w: number,
  o?: Partial<CertElement>
): CertElement {
  const e: CertElement = {
    id: 'e' + (++T.n),
    type: 'qr',
    label: 'Verification QR',
    x,
    y,
    w,
    h: w,
    color: '#000000',
    qbg: '#ffffff',
    qstyle: 'square',
    opacity: 1,
    rot: 0,
    ...(o || {}),
  };
  T.els.push(e);
  return e;
}

export function decorSVG(name: 'seal' | 'divider' | 'corner' | 'stars'): {
  url: string;
  w: number;
  h: number;
} {
  let w = 200;
  let h = 200;
  let b = '';
  const pt = (cx: number, cy: number, r: number, a: number) =>
    (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2);
  const circ = (r: number, cx = 100, cy = 100) =>
    `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const star = (cx: number, cy: number, ro: number, ri: number) => {
    let d = '';
    for (let i = 0; i < 10; i++) {
      d += (i ? 'L' : 'M') + pt(cx, cy, i % 2 ? ri : ro, -Math.PI / 2 + (i * Math.PI) / 5);
    }
    return d + 'Z';
  };

  if (name === 'seal') {
    let d = '';
    for (let i = 0; i < 64; i++) {
      d += (i ? 'L' : 'M') + pt(100, 100, i % 2 ? 90 : 98, (i * Math.PI) / 32);
    }
    d += 'Z';
    b = `<path fill-rule="evenodd" d="${d}${circ(84)}"/><path fill-rule="evenodd" d="${circ(
      76
    )}${circ(72)}"/><path d="${star(100, 100, 32, 13)}"/>`;
  } else if (name === 'divider') {
    w = 600;
    h = 40;
    b =
      '<rect x="6" y="19" width="240" height="2"/><rect x="354" y="19" width="240" height="2"/><path d="M300 5l15 15-15 15-15-15z"/><circle cx="262" cy="20" r="3.5"/><circle cx="338" cy="20" r="3.5"/><path d="M0 20l6-4v8zM600 20l-6-4v8z"/>';
  } else if (name === 'corner') {
    b =
      '<path d="M10 190V10h180" fill="none" stroke="#000" stroke-width="5"/><path d="M28 172V28h144" fill="none" stroke="#000" stroke-width="2"/><circle cx="10" cy="10" r="9"/><circle cx="28" cy="28" r="5"/>';
  } else if (name === 'stars') {
    w = 300;
    h = 60;
    for (let i = 0; i < 5; i++) b += `<path d="${star(30 + 60 * i, 32, 26, 11)}"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${b}</svg>`;
  return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), w, h };
}

function addDecor(
  T: CertTemplate,
  name: 'seal' | 'divider' | 'corner' | 'stars',
  x: number,
  y: number,
  w: number,
  tint: string,
  o?: Partial<CertElement>
): CertElement {
  const d = decorSVG(name);
  return mkImage(T, addTemplateAsset(T, d.url), x, y, w, (w * d.h) / d.w, {
    label: name[0].toUpperCase() + name.slice(1),
    tint,
    ...(o || {}),
  });
}

export function buildTemplateMegathil(): CertTemplate {
  const T = createBlankTemplate('megathil');
  T.name = 'Megathil x EGS Pillay';
  T.desc = 'Your original Megathil x EGS Pillay certificate, fully editable';
  T.bgColor = '#fffef9';
  T.bg = addTemplateAsset(T, MEGATHIL_ASSETS.bg);

  const NAVY = '#1b2a47';
  const SER = 'Times New Roman';
  const PF = 'Playfair Display';
  const M: Partial<CertElement> = { va: 'middle' };

  mkImage(T, addTemplateAsset(T, MEGATHIL_ASSETS.megathil), 279, 170, 322, 132, {
    label: 'Megathil Logo',
  });
  mkImage(T, addTemplateAsset(T, MEGATHIL_ASSETS.egs), 1669, 213, 422, 194, {
    label: 'Partner College Logo',
  });
  mkText(T, 'CERTIFICATE', 1000, 180, 900, 98, {
    label: 'Heading',
    font: 'Montserrat',
    weight: '700',
    color: NAVY,
    wrap: false,
    ...M,
  });
  mkText(T, 'OF COMPLETION', 1000, 280, 800, 52, {
    label: 'Subheading',
    font: 'Poppins',
    color: '#222222',
    wrap: false,
    ...M,
  });
  mkText(T, 'This certificate is presented to', 1000, 361, 1000, 38, {
    label: 'Presented To',
    font: 'Lora',
    wrap: false,
    ...M,
  });
  mkText(T, 'Mr./Ms.', 360, 622, 320, 62, {
    label: 'Prefix',
    font: SER,
    weight: '700',
    color: '#111111',
    wrap: false,
    ...M,
  });
  mkText(T, '{{Student Name}}', 1090, 590, 1040, 62, {
    label: 'Student Name',
    font: SER,
    weight: '700',
    color: '#111111',
    wrap: false,
    ...M,
  });
  mkLine(T, 1090, 638, 1150, 2.5, NAVY, { label: 'Name Rule' });
  mkText(
    T,
    "studying {{Year}} {{Department}} at EGS Pillay Arts & Science College, Nagapattinam, has successfully completed the 12-Day **Campus to Confidence** Program conducted by **Megathil Endeavours**, from 30th November 2026 to 12th December 2026, as part of the institution's Career Readiness Enhancement Initiative.",
    1000,
    709,
    1740,
    46,
    { label: 'Program Citation', font: SER, align: 'justify', lh: 1.46, color: '#111111' }
  );
  mkText(T, 'DATE :', 272, 1205, 240, 30, {
    label: 'Date Label',
    font: PF,
    weight: '700',
    color: '#111111',
    align: 'left',
    wrap: false,
    ...M,
  });
  mkText(T, '{{Issued Date}}', 435, 1205, 280, 32, {
    label: 'Issued Date',
    font: PF,
    weight: '700',
    color: '#111111',
    align: 'left',
    wrap: false,
    ...M,
  });
  mkText(T, 'PLACE :', 265, 1268, 240, 30, {
    label: 'Place Label',
    font: PF,
    weight: '700',
    color: '#111111',
    align: 'left',
    wrap: false,
    ...M,
  });
  mkText(T, 'Nagapattinam', 449, 1268, 320, 32, {
    label: 'Place Value',
    font: PF,
    weight: '700',
    color: '#111111',
    align: 'left',
    wrap: false,
    ...M,
  });
  mkImage(T, addTemplateAsset(T, MEGATHIL_ASSETS.sign), 1635, 1150, 326, 92, {
    label: 'CEO Signature',
  });
  mkLine(T, 1626, 1188, 292, 2, '#111111', { label: 'Signature Line' });
  mkText(
    T,
    '**Thendral Rajendran**\n**CEO & Founder**\nMegathil Endeavours\n(OPC) Pvt. Ltd.',
    1625,
    1194,
    440,
    26,
    { label: 'Signatory Details', font: PF, color: '#111111' }
  );
  mkQR(T, 1000, 1195, 190, { label: 'Verification QR' });
  mkText(T, 'Certificate ID: {{Certificate ID}}', 1000, 1315, 800, 24, {
    label: 'Certificate ID',
    font: 'Montserrat',
    color: '#333333',
    wrap: false,
    ...M,
  });

  return T;
}

export function buildTemplateRoyal(): CertTemplate {
  const T = createBlankTemplate('royal');
  T.name = 'Royal Gold';
  T.desc = 'Ornate gold border, script name';
  T.bgColor = '#fffdf5';
  T.border = { style: 'double', color: '#b8892b', w: 10, inset: 46, gap: 22 };

  const G = '#b8892b';
  const DG = '#8a6a1f';
  const M: Partial<CertElement> = { va: 'middle', wrap: false };

  (
    [
      [160, 160, 0],
      [1840, 160, 90],
      [1840, 1254, 180],
      [160, 1254, 270],
    ] as const
  ).forEach((c) => addDecor(T, 'corner', c[0], c[1], 150, G, { rot: c[2] }));
  addDecor(T, 'seal', 1000, 150, 150, G);
  mkText(T, 'CERTIFICATE', 1000, 330, 1500, 118, {
    font: 'Cinzel',
    weight: '700',
    color: DG,
    ...M,
  });
  mkText(T, 'OF COMPLETION', 1000, 432, 1000, 46, {
    font: 'Cinzel',
    color: '#444444',
    ls: 14,
    ...M,
  });
  addDecor(T, 'divider', 1000, 505, 560, G);
  mkText(T, 'This certificate is proudly presented to', 1000, 585, 1200, 44, {
    font: 'Cormorant Garamond',
    italic: true,
    color: '#555555',
    ...M,
  });
  mkText(T, '{{Student Name}}', 1000, 720, 1500, 140, {
    font: 'Great Vibes',
    color: DG,
    ...M,
  });
  mkLine(T, 1000, 805, 900, 2, G);
  mkText(
    T,
    'for successfully completing the **{{Program}}** programme conducted by **Megathil Endeavours**.',
    1000,
    850,
    1300,
    44,
    { font: 'Cormorant Garamond', color: '#333333', lh: 1.45 }
  );
  mkLine(T, 440, 1195, 360, 2, '#333333');
  mkText(T, '{{Issued Date}}', 440, 1150, 400, 40, {
    font: 'Cormorant Garamond',
    color: '#222222',
    ...M,
  });
  mkText(T, 'Date', 440, 1240, 400, 34, {
    font: 'Cormorant Garamond',
    italic: true,
    color: '#555555',
    ...M,
  });
  mkLine(T, 1560, 1195, 360, 2, '#333333');
  mkText(T, 'Authorised Signatory', 1560, 1240, 400, 34, {
    font: 'Cormorant Garamond',
    italic: true,
    color: '#555555',
    ...M,
  });
  mkQR(T, 1000, 1170, 170);
  mkText(T, 'ID: {{Certificate ID}}', 1000, 1285, 500, 22, {
    font: 'Montserrat',
    color: '#555555',
    ...M,
  });

  return T;
}

export function buildTemplateNavy(): CertTemplate {
  const T = createBlankTemplate('navy');
  T.name = 'Modern Navy';
  T.desc = 'Side band, clean modern look';

  const NAVY = '#1b2a47';
  const GOLD = '#b8892b';
  const M: Partial<CertElement> = { va: 'middle', wrap: false };

  mkShape(T, 280, 707, 560, 1414, {
    label: 'Navy Side Band',
    fill: '#1b2a47',
    fill2: '#2d4d92',
    grad: true,
    gradAngle: 90,
  });
  mkShape(T, 566, 707, 12, 1414, { label: 'Gold Accent Strip', fill: GOLD });
  mkShape(T, 280, 190, 440, 190, { label: 'Logo Card', fill: '#ffffff', radius: 24 });
  mkImage(T, addTemplateAsset(T, MEGATHIL_ASSETS.megathil), 280, 190, 322, 132, {
    label: 'Megathil Logo',
  });
  mkText(T, 'CERTIFICATE', 280, 520, 480, 62, {
    font: 'Montserrat',
    weight: '700',
    color: '#ffffff',
    ls: 4,
    ...M,
  });
  mkText(T, 'OF COMPLETION', 280, 590, 480, 34, {
    font: 'Poppins',
    color: '#e3cf94',
    ls: 8,
    ...M,
  });
  mkLine(T, 280, 650, 120, 4, GOLD);
  mkText(T, 'Campus to\nConfidence', 280, 740, 440, 50, {
    font: 'Playfair Display',
    italic: true,
    color: '#ffffff',
    va: 'middle',
  });
  mkQR(T, 280, 1085, 230);
  mkText(T, 'Scan to verify', 280, 1230, 440, 26, {
    font: 'Poppins',
    color: '#e3cf94',
    ...M,
  });
  mkText(T, '{{Certificate ID}}', 280, 1275, 500, 22, {
    font: 'Montserrat',
    color: '#ffffff',
    ...M,
  });
  mkImage(T, addTemplateAsset(T, MEGATHIL_ASSETS.egs), 1560, 175, 422, 194, {
    label: 'Partner Logo',
  });
  mkText(T, 'This is to certify that', 1280, 400, 1200, 40, {
    font: 'Poppins',
    color: '#667085',
    ...M,
  });
  mkText(T, '{{Student Name}}', 1280, 520, 1200, 96, {
    font: 'Playfair Display',
    weight: '700',
    color: NAVY,
    ...M,
  });
  mkLine(T, 1280, 592, 900, 3, GOLD);
  mkText(
    T,
    'studying {{Year}} {{Department}} at EGS Pillay Arts & Science College, Nagapattinam, has successfully completed the **{{Program}}** Program conducted by **Megathil Endeavours**.',
    1280,
    670,
    1100,
    40,
    { font: 'Lora', align: 'justify', lh: 1.6, color: '#333333' }
  );
  mkText(T, 'Date: {{Issued Date}}\nPlace: Nagapattinam', 930, 1180, 500, 32, {
    font: 'Poppins',
    color: '#333333',
    align: 'left',
    lh: 1.6,
  });
  mkImage(T, addTemplateAsset(T, MEGATHIL_ASSETS.sign), 1640, 1130, 326, 92, {
    label: 'CEO Signature',
  });
  mkLine(T, 1640, 1180, 340, 2, '#333333');
  mkText(T, '**Thendral Rajendran**\nCEO & Founder, Megathil Endeavours', 1640, 1200, 460, 24, {
    font: 'Poppins',
    color: '#333333',
  });

  return T;
}

export function buildTemplateBlank(): CertTemplate {
  const T = createBlankTemplate('blank');
  T.name = 'Blank';
  T.desc = 'Start from scratch';
  mkText(T, 'Your title here', 1000, 300, 1400, 100, {
    font: 'Playfair Display',
    weight: '700',
    color: '#1b2a47',
    va: 'middle',
    wrap: false,
  });
  mkText(T, '{{Student Name}}', 1000, 640, 1400, 90, {
    font: 'Lora',
    color: '#111111',
    va: 'middle',
    wrap: false,
  });
  mkQR(T, 1000, 1170, 190);
  mkText(T, 'Certificate ID: {{Certificate ID}}', 1000, 1300, 800, 24, {
    font: 'Montserrat',
    color: '#333333',
    va: 'middle',
    wrap: false,
  });
  return T;
}

export const BUILTIN_TEMPLATES: CertTemplate[] = [
  buildTemplateMegathil(),
  buildTemplateRoyal(),
  buildTemplateNavy(),
  buildTemplateBlank(),
];

export function normalizeImportedTemplate(raw: Record<string, unknown>): CertTemplate {
  if (raw && raw.v === 2 && Array.isArray(raw.els)) {
    const t = raw as unknown as CertTemplate;
    return {
      ...t,
      id: t.id || `imported-${Date.now()}`,
      W: t.W || 2000,
      H: t.H || 1414,
      mmW: t.mmW || 297,
      mmH: t.mmH || 210,
      assets: t.assets || {},
      border: t.border || { style: 'none', color: '#b8892b', w: 12, inset: 60, gap: 30 },
    };
  }
  // Support migrating legacy v1 .certdesign.json exports
  const T = createBlankTemplate(`imported-${Date.now()}`);
  T.name = String(raw.name || 'Imported Design');
  T.W = Number(raw.W || 2000);
  T.H = Number(raw.H || 1414);
  T.mmW = T.W >= T.H ? 297 : 210;
  T.mmH = T.W >= T.H ? 210 : 297;
  T.bgColor = String(raw.bgColor || '#ffffff');
  if (typeof raw.bg === 'string' && raw.bg) {
    T.bg = addTemplateAsset(T, raw.bg);
  }
  if (raw.border) {
    T.border = {
      style: 'double',
      color: String(raw.borderColor || '#b8892b'),
      w: T.W * 0.006,
      inset: T.W * 0.03,
      gap: T.W * 0.015,
    };
  }
  const px = (v: number) => (v / 100) * T.W;
  const py = (v: number) => (v / 100) * T.H;
  const els = Array.isArray(raw.els) ? raw.els : [];
  els.forEach((e: Record<string, unknown>) => {
    if (e.type === 'text') {
      const w = px(Number(e.maxW || 60));
      let x = px(Number(e.x || 50));
      if (e.align === 'left') x += w / 2;
      else if (e.align === 'right') x -= w / 2;
      mkText(T, String(e.text || ''), x, py(Number(e.y || 50)), w, Number(e.size || 40), {
        font: String(e.font || 'Lora'),
        weight: String(e.weight || '400'),
        italic: !!e.italic,
        color: String(e.color || '#111111'),
        align: (e.align as CertElement['align']) || 'center',
        lh: Number(e.lh || 1.25),
        wrap: !!e.wrap,
        va: 'middle',
      });
    } else if (e.type === 'image' && typeof e.src === 'string') {
      mkImage(T, addTemplateAsset(T, e.src), px(Number(e.x || 50)), py(Number(e.y || 50)), px(Number(e.w || 20)), 0);
    } else if (e.type === 'qr') {
      mkQR(T, px(Number(e.x || 50)), py(Number(e.y || 80)), Number(e.size || 200));
    } else if (e.type === 'line') {
      mkLine(T, px(Number(e.x || 50)), py(Number(e.y || 50)), px(Number(e.w || 40)), Number(e.th || 2), String(e.color || '#111111'));
    }
  });
  return T;
}

export const SAMPLE_COHORT: StudentRow[] = [
  {
    'Student Name': 'Aarav Karthik',
    Department: 'B.E. Computer Science',
    Year: 'III Year',
    Program: 'Campus to Confidence',
    'Issued Date': '12.12.2026',
  },
  {
    'Student Name': 'Divya Dharshini S',
    Department: 'B.Sc. Computer Science',
    Year: 'III Year',
    Program: 'Campus to Confidence',
    'Issued Date': '12.12.2026',
  },
  {
    'Student Name': 'Harishankar Murugan',
    Department: 'B.C.A.',
    Year: 'III Year',
    Program: 'Campus to Confidence',
    'Issued Date': '12.12.2026',
  },
  {
    'Student Name': 'Keerthana Balasubramanian',
    Department: 'B.Com. Corporate Secretaryship',
    Year: 'III Year',
    Program: 'Campus to Confidence',
    'Issued Date': '12.12.2026',
  },
  {
    'Student Name': 'Praveen Kumar R',
    Department: 'B.B.A.',
    Year: 'III Year',
    Program: 'Campus to Confidence',
    'Issued Date': '12.12.2026',
  },
  {
    'Student Name': 'Subhashini Venkatesan',
    Department: 'M.Sc. Information Technology',
    Year: 'II Year',
    Program: 'Campus to Confidence',
    'Issued Date': '12.12.2026',
  },
];
