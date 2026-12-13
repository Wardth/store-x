import type { ProductImage } from '@/types';

/**
 * Self-contained demo product photos.
 *
 * The demo store has no Supabase Storage, so each "photo" is a small generated
 * SVG delivered as a data URL. Next/Image automatically skips the optimizer for
 * data URLs, which keeps the demo fully offline without widening
 * `images.remotePatterns` in next.config.mjs.
 */

export type DemoImageKind = 'cement' | 'rebar' | 'paint' | 'tile';

export interface DemoGallerySpec {
  kind: DemoImageKind;
  brand: string;
  title: string;
  subtitle: string;
  palette?: Partial<DemoPalette>;
}

interface DemoPalette {
  from: string;
  to: string;
  accent: string;
  deep: string;
  surface: string;
}

const DEFAULT_PALETTES: Record<DemoImageKind, DemoPalette> = {
  cement: {
    from: '#FFF3DE',
    to: '#F0C284',
    accent: '#D9531E',
    deep: '#4A2A18',
    surface: '#F7E8C8',
  },
  rebar: {
    from: '#EDF2F7',
    to: '#A9B8C8',
    accent: '#0E7490',
    deep: '#1F2937',
    surface: '#CBD5E1',
  },
  paint: {
    from: '#EAF3FF',
    to: '#B4D2F4',
    accent: '#1D4ED8',
    deep: '#172554',
    surface: '#F8FAFC',
  },
  tile: {
    from: '#FAF7F2',
    to: '#D9CFC2',
    accent: '#B45309',
    deep: '#3F3A34',
    surface: '#F8FAFC',
  },
};

const SHOT_LABELS = ['Tampak depan', 'Detail bahan', 'Kemasan'];

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function dataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

function cementBag(
  palette: DemoPalette,
  spec: DemoGallerySpec,
  transform: string,
  opacity = 1,
): string {
  return `
    <g transform="${transform}" filter="url(#shadow)" opacity="${opacity}">
      <rect width="430" height="540" rx="30" fill="${palette.surface}" />
      <path d="M0 92 Q215 142 430 92 L430 0 L0 0 Z" fill="${palette.deep}" opacity=".12" />
      <path d="M0 92 Q215 142 430 92" fill="none" stroke="${palette.deep}" stroke-opacity=".18" stroke-width="6" />
      <rect y="210" width="430" height="180" fill="${palette.accent}" />
      <text x="215" y="266" text-anchor="middle" font-size="42" font-weight="800" fill="#fff">
        ${esc(spec.brand.toUpperCase())}
      </text>
      <text x="215" y="314" text-anchor="middle" font-size="27" font-weight="700" fill="#fff">
        ${esc(spec.title)}
      </text>
      <text x="215" y="354" text-anchor="middle" font-size="23" fill="#fff" opacity=".9">
        ${esc(spec.subtitle)}
      </text>
      <rect x="32" y="438" width="366" height="16" rx="8" fill="${palette.deep}" opacity=".15" />
      <rect x="32" y="474" width="252" height="12" rx="6" fill="${palette.deep}" opacity=".12" />
      <circle cx="366" cy="482" r="34" fill="${palette.deep}" opacity=".1" />
      <path d="M430 70 L430 540 L388 540 L388 70 Z" fill="${palette.deep}" opacity=".07" />
      <path d="M28 28 Q215 62 402 28" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="8" />
    </g>
  `;
}

function cementArt(palette: DemoPalette, spec: DemoGallerySpec, variant: number): string {
  const floor = `
    <ellipse cx="600" cy="905" rx="360" ry="52" fill="${palette.deep}" opacity=".13" />
    <ellipse cx="600" cy="905" rx="250" ry="30" fill="${palette.deep}" opacity=".08" />
  `;

  if (variant === 1) {
    return `
      ${floor}
      <g opacity=".55">
        <circle cx="220" cy="250" r="90" fill="#fff" />
        <circle cx="1000" cy="740" r="150" fill="${palette.accent}" opacity=".14" />
        <path d="M120 940 Q360 820 600 900 T1080 850" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" opacity=".35" />
      </g>
      ${cementBag(palette, spec, 'translate(255 110) rotate(3) scale(1.32)')}
      <g fill="${palette.deep}" opacity=".18">
        <circle cx="190" cy="880" r="9" />
        <circle cx="240" cy="920" r="6" />
        <circle cx="930" cy="860" r="11" />
        <circle cx="995" cy="910" r="7" />
      </g>
    `;
  }

  if (variant === 2) {
    return `
      ${floor}
      <g transform="translate(220 850)">
        <rect width="780" height="38" rx="10" fill="#9A6535" />
        <rect y="34" width="780" height="30" rx="8" fill="#7C4F27" />
        <rect x="62" y="64" width="72" height="42" fill="#7C4F27" />
        <rect x="648" y="64" width="72" height="42" fill="#7C4F27" />
      </g>
      ${cementBag(palette, spec, 'translate(250 520) rotate(-2) scale(.66)', 0.95)}
      ${cementBag(palette, spec, 'translate(530 520) rotate(2) scale(.66)', 0.95)}
      ${cementBag(palette, spec, 'translate(390 300) rotate(-2) scale(.66)')}
    `;
  }

  return `
    ${floor}
    ${cementBag(palette, spec, 'translate(200 300) rotate(-11) scale(.84)', 0.7)}
    ${cementBag(palette, spec, 'translate(392 188) rotate(-3) scale(1.06)')}
    <path d="M300 905 Q450 850 610 895 T900 885" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" opacity=".3" />
    <g fill="${palette.deep}" opacity=".16">
      <circle cx="260" cy="905" r="8" />
      <circle cx="310" cy="930" r="5" />
      <circle cx="840" cy="900" r="9" />
    </g>
  `;
}

function rebarRod(
  transform: string,
  length = 880,
  width = 42,
  opacity = 1,
): string {
  let ribs = '';
  for (let x = 70; x < length - 40; x += 56) {
    ribs += `<path d="M${x} 6 L${x - 24} ${width - 6}" stroke="#fff" stroke-opacity=".28" stroke-width="5" />`;
  }
  return `
    <g transform="${transform}" filter="url(#shadow)" opacity="${opacity}">
      <rect width="${length}" height="${width}" rx="${width / 2}" fill="url(#steel)" />
      <rect y="5" width="${length}" height="${Math.max(6, width * 0.22)}" rx="6" fill="#fff" opacity=".3" />
      ${ribs}
    </g>
  `;
}

function rebarArt(palette: DemoPalette, spec: DemoGallerySpec, variant: number): string {
  if (variant === 1) {
    return `
      <ellipse cx="610" cy="905" rx="390" ry="46" fill="${palette.deep}" opacity=".13" />
      ${rebarRod('translate(60 655) rotate(-19)', 1120, 94, 0.95)}
      <g transform="translate(730 480)" filter="url(#shadow)">
        <circle r="190" fill="url(#steel)" />
        <circle r="190" fill="none" stroke="${palette.deep}" stroke-opacity=".35" stroke-width="8" />
        <circle r="138" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="9" />
        <circle r="82" fill="${palette.deep}" opacity=".35" />
        <circle r="42" fill="${palette.deep}" opacity=".55" />
        <circle r="190" fill="none" stroke="${palette.accent}" stroke-width="10" stroke-dasharray="26 20" opacity=".7" />
      </g>
      <g fill="${palette.deep}" opacity=".18">
        <circle cx="240" cy="860" r="9" />
        <circle cx="1000" cy="850" r="7" />
      </g>
    `;
  }

  if (variant === 2) {
    return `
      <ellipse cx="620" cy="900" rx="410" ry="48" fill="${palette.deep}" opacity=".13" />
      <g transform="translate(145 555) rotate(-7)">
        ${rebarRod('translate(0 0)', 930, 38, 0.96)}
        ${rebarRod('translate(0 55)', 930, 38, 0.96)}
        ${rebarRod('translate(0 110)', 930, 38, 0.96)}
        ${rebarRod('translate(0 165)', 930, 38, 0.96)}
        <rect x="218" y="-22" width="34" height="248" rx="12" fill="${palette.deep}" opacity=".75" />
        <rect x="654" y="-22" width="34" height="248" rx="12" fill="${palette.deep}" opacity=".75" />
        <g transform="translate(688 12)">
          <rect width="220" height="126" rx="14" fill="#fff" opacity=".94" />
          <text x="110" y="48" text-anchor="middle" font-size="30" font-weight="800" fill="${palette.deep}">12 METER</text>
          <text x="110" y="88" text-anchor="middle" font-size="22" letter-spacing="2" fill="${palette.accent}">SNI CERTIFIED</text>
        </g>
      </g>
      <text x="600" y="940" text-anchor="middle" font-size="26" fill="${palette.deep}" opacity=".55">
        ${esc(spec.subtitle)}
      </text>
    `;
  }

  return `
    <ellipse cx="610" cy="910" rx="420" ry="48" fill="${palette.deep}" opacity=".13" />
    ${rebarRod('translate(50 640) rotate(-23)', 1010, 44, 0.65)}
    ${rebarRod('translate(110 710) rotate(-23)', 1010, 44, 0.8)}
    ${rebarRod('translate(170 780) rotate(-23)', 1010, 44, 0.9)}
    ${rebarRod('translate(230 850) rotate(-23)', 1010, 44)}
    <path d="M250 930 Q450 880 650 920 T980 890" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" opacity=".32" />
  `;
}

function paintBucket(
  palette: DemoPalette,
  spec: DemoGallerySpec,
  transform: string,
): string {
  return `
    <g transform="${transform}" filter="url(#shadow)">
      <path d="M74 96 C74 -24 366 -24 366 96" fill="none" stroke="${palette.deep}" stroke-width="20" stroke-linecap="round" opacity=".45" />
      <rect x="20" y="78" width="400" height="432" rx="26" fill="url(#bucket)" />
      <ellipse cx="220" cy="78" rx="200" ry="38" fill="${palette.deep}" opacity=".22" />
      <ellipse cx="220" cy="78" rx="158" ry="25" fill="#fff" opacity=".55" />
      <rect y="212" width="400" height="168" fill="${palette.accent}" />
      <text x="200" y="266" text-anchor="middle" font-size="40" font-weight="800" fill="#fff">
        ${esc(spec.brand.toUpperCase())}
      </text>
      <text x="200" y="309" text-anchor="middle" font-size="24" font-weight="700" fill="#fff">
        ${esc(spec.title)}
      </text>
      <text x="200" y="345" text-anchor="middle" font-size="21" fill="#fff" opacity=".9">
        ${esc(spec.subtitle)}
      </text>
      <rect y="454" width="400" height="28" rx="10" fill="${palette.deep}" opacity=".12" />
      <circle cx="342" cy="420" r="26" fill="#fff" opacity=".45" />
      <path d="M400 110 L400 492 L362 492 L362 110 Z" fill="${palette.deep}" opacity=".1" />
    </g>
  `;
}

function paintArt(palette: DemoPalette, spec: DemoGallerySpec, variant: number): string {
  if (variant === 1) {
    return `
      <ellipse cx="600" cy="900" rx="390" ry="50" fill="${palette.deep}" opacity=".14" />
      <g opacity=".7">
        <circle cx="210" cy="235" r="86" fill="${palette.accent}" opacity=".18" />
        <circle cx="1000" cy="330" r="126" fill="#fff" opacity=".4" />
        <circle cx="980" cy="780" r="70" fill="${palette.accent}" opacity=".16" />
      </g>
      <g transform="translate(335 230) scale(1.08)" filter="url(#shadow)">
        <path d="M40 118 C40 -20 400 -20 400 118" fill="none" stroke="${palette.deep}" stroke-width="22" stroke-linecap="round" opacity=".4" />
        <path d="M0 130 C0 70 440 70 440 130 L420 510 C410 548 30 548 20 510 Z" fill="url(#bucket)" />
        <ellipse cx="220" cy="130" rx="220" ry="52" fill="${palette.accent}" />
        <ellipse cx="220" cy="126" rx="190" ry="38" fill="#fff" opacity=".25" />
        <path d="M42 180 C90 160 350 160 398 180" fill="none" stroke="#fff" stroke-width="9" stroke-opacity=".35" />
        <path d="M214 156 C230 222 190 244 216 290 C238 330 206 360 220 410" fill="none" stroke="${palette.accent}" stroke-width="18" stroke-linecap="round" opacity=".8" />
      </g>
      <g transform="translate(820 590) rotate(-28)">
        <rect width="22" height="310" rx="11" fill="#9A6535" />
        <path d="M-34 0 H56 V80 H-34 Z" fill="${palette.deep}" />
        <path d="M-34 80 H56 V138 C56 152 44 162 30 162 H-8 C-22 162 -34 152 -34 138 Z" fill="${palette.accent}" />
      </g>
      <g fill="${palette.accent}" opacity=".7">
        <circle cx="175" cy="845" r="12" />
        <circle cx="225" cy="872" r="7" />
        <circle cx="960" cy="860" r="9" />
      </g>
    `;
  }

  if (variant === 2) {
    return `
      <ellipse cx="600" cy="920" rx="430" ry="42" fill="${palette.deep}" opacity=".12" />
      <g filter="url(#shadow)">
        <rect x="170" y="150" width="760" height="520" rx="26" fill="#fff" opacity=".9" />
        <rect x="240" y="220" width="620" height="380" rx="16" fill="${palette.accent}" opacity=".86" />
        <path d="M240 470 Q390 390 500 470 T860 420 L860 600 L240 600 Z" fill="${palette.accent}" />
        <path d="M282 256 Q430 210 600 258" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity=".18" />
      </g>
      <g transform="translate(770 560) rotate(-24)" filter="url(#shadow)">
        <rect width="24" height="330" rx="12" fill="#9A6535" />
        <rect x="-38" y="-16" width="100" height="94" rx="16" fill="${palette.deep}" />
        <rect x="-38" y="78" width="100" height="44" rx="8" fill="${palette.accent}" />
      </g>
      ${paintBucket(palette, spec, 'translate(110 600) scale(.52)')}
      <path d="M300 770 Q370 720 440 766 T580 760" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" opacity=".36" />
    `;
  }

  return `
    <ellipse cx="600" cy="908" rx="410" ry="48" fill="${palette.deep}" opacity=".13" />
    <g opacity=".8">
      <circle cx="190" cy="330" r="88" fill="${palette.accent}" opacity=".2" />
      <circle cx="1005" cy="270" r="112" fill="#fff" opacity=".42" />
      <circle cx="1010" cy="800" r="74" fill="${palette.deep}" opacity=".1" />
    </g>
    ${paintBucket(palette, spec, 'translate(330 238) scale(1.04)')}
    <g transform="translate(810 625) rotate(-16)">
      <rect width="22" height="300" rx="11" fill="#9A6535" />
      <rect x="-38" y="-12" width="98" height="86" rx="16" fill="${palette.deep}" />
      <rect x="-38" y="74" width="98" height="42" rx="8" fill="${palette.accent}" />
    </g>
    <g transform="translate(760 280)">
      <circle r="72" fill="${palette.accent}" opacity=".85" />
      <circle r="42" fill="#fff" opacity=".55" />
      <circle r="16" fill="${palette.deep}" opacity=".3" />
    </g>
    <path d="M260 905 Q430 850 620 898 T950 880" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" opacity=".34" />
  `;
}

function tileVeins(palette: DemoPalette): string {
  return `
    <g fill="none" stroke="${palette.deep}" stroke-linecap="round">
      <path d="M-40 150 C 80 100 150 240 250 190 S 430 70 670 130" stroke-opacity=".16" stroke-width="8" />
      <path d="M-30 320 C 90 260 200 380 320 330 S 520 220 670 280" stroke-opacity=".1" stroke-width="4" />
      <path d="M80 660 C 140 500 260 520 320 400 S 430 250 540 210" stroke-opacity=".13" stroke-width="6" />
      <path d="M430 660 C 470 540 540 500 590 380 S 620 220 650 140" stroke-opacity=".1" stroke-width="4" />
      <path d="M0 480 C 150 440 280 500 420 470 S 560 430 670 450" stroke-opacity=".08" stroke-width="3" />
    </g>
  `;
}

function tileFace(palette: DemoPalette, transform: string, extra = ''): string {
  return `
    <g transform="${transform}" filter="url(#shadow)">
      <rect width="620" height="620" rx="12" fill="${palette.surface}" />
      <g clip-path="url(#tileClip)">
        <rect width="620" height="620" fill="#FDFEFE" />
        ${tileVeins(palette)}
        <polygon points="0,0 420,0 0,420" fill="#fff" opacity=".3" />
        <rect width="620" height="620" fill="none" stroke="${palette.deep}" stroke-opacity=".1" stroke-width="4" />
        ${extra}
      </g>
    </g>
  `;
}

function tileArt(palette: DemoPalette, spec: DemoGallerySpec, variant: number): string {
  if (variant === 1) {
    return `
      <ellipse cx="600" cy="905" rx="400" ry="46" fill="${palette.deep}" opacity=".13" />
      ${tileFace(palette, 'translate(260 180) rotate(-3) scale(.86)', `
        <path d="M310 0 V620 M0 310 H620" stroke="${palette.deep}" stroke-opacity=".16" stroke-width="8" />
        <path d="M310 0 V620 M0 310 H620" stroke="#fff" stroke-opacity=".6" stroke-width="4" />
      `)}
      <g transform="translate(780 600) rotate(-10)" filter="url(#shadow)">
        <rect width="250" height="300" rx="18" fill="#fff" opacity=".94" />
        <rect x="24" y="24" width="202" height="132" rx="8" fill="${palette.accent}" opacity=".18" />
        <text x="125" y="82" text-anchor="middle" font-size="34" font-weight="800" fill="${palette.deep}">60 × 60</text>
        <text x="125" y="120" text-anchor="middle" font-size="20" letter-spacing="2" fill="${palette.accent}">GLOSSY</text>
        <text x="125" y="214" text-anchor="middle" font-size="22" fill="${palette.deep}" opacity=".7">${esc(spec.subtitle)}</text>
      </g>
    `;
  }

  if (variant === 2) {
    return `
      <ellipse cx="600" cy="925" rx="430" ry="42" fill="${palette.deep}" opacity=".12" />
      ${tileFace(palette, 'translate(610 170) rotate(9) scale(.56)')}
      <g transform="translate(220 430) rotate(-4)" filter="url(#shadow)">
        <rect width="700" height="390" rx="24" fill="#E7D7C4" />
        <rect width="700" height="132" rx="24" fill="#F1E5D5" />
        <rect x="72" y="82" width="556" height="246" rx="16" fill="#fff" opacity=".93" />
        <text x="350" y="142" text-anchor="middle" font-size="24" letter-spacing="4" font-weight="700" fill="${palette.accent}">${esc(spec.brand.toUpperCase())}</text>
        <text x="350" y="198" text-anchor="middle" font-size="42" font-weight="800" fill="${palette.deep}">${esc(spec.title)}</text>
        <text x="350" y="244" text-anchor="middle" font-size="24" fill="${palette.deep}" opacity=".65">${esc(spec.subtitle)}</text>
        <rect x="240" y="272" width="220" height="8" rx="4" fill="${palette.accent}" />
      </g>
      <path d="M250 920 Q420 860 620 905 T960 890" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" opacity=".32" />
    `;
  }

  return `
    <ellipse cx="600" cy="908" rx="430" ry="48" fill="${palette.deep}" opacity=".13" />
    ${tileFace(palette, 'translate(460 130) rotate(7) scale(.78)', `
      <path d="M0 0 L620 0" stroke="#fff" stroke-opacity=".5" stroke-width="3" />
    `)}
    ${tileFace(palette, 'translate(215 250) rotate(-6) scale(.92)')}
    <g transform="translate(830 700) rotate(8)">
      <rect width="180" height="180" rx="14" fill="#fff" opacity=".9" />
      <rect x="20" y="20" width="140" height="140" rx="8" fill="${palette.accent}" opacity=".16" />
      <text x="90" y="88" text-anchor="middle" font-size="30" font-weight="800" fill="${palette.deep}">60</text>
      <text x="90" y="130" text-anchor="middle" font-size="22" fill="${palette.deep}" opacity=".6">× 60 cm</text>
    </g>
  `;
}

const ART_BY_KIND: Record<
  DemoImageKind,
  (palette: DemoPalette, spec: DemoGallerySpec, variant: number) => string
> = {
  cement: cementArt,
  rebar: rebarArt,
  paint: paintArt,
  tile: tileArt,
};

function frame(spec: DemoGallerySpec, palette: DemoPalette, variant: number, art: string): string {
  const label = SHOT_LABELS[variant] ?? 'Foto produk';
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200" role="img" aria-label="${esc(`${spec.title} - ${label}`)}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${palette.from}" />
          <stop offset="1" stop-color="${palette.to}" />
        </linearGradient>
        <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#9CA3AF" />
          <stop offset=".45" stop-color="#E5E7EB" />
          <stop offset="1" stop-color="#6B7280" />
        </linearGradient>
        <linearGradient id="bucket" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#D1D5DB" />
          <stop offset=".3" stop-color="#F8FAFC" />
          <stop offset=".72" stop-color="#E5E7EB" />
          <stop offset="1" stop-color="#9CA3AF" />
        </linearGradient>
        <pattern id="grid" width="80" height="80" patternUnits="userSpaceOnUse">
          <path d="M80 0H0V80" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2" />
        </pattern>
        <clipPath id="tileClip">
          <rect width="620" height="620" rx="12" />
        </clipPath>
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="22" stdDeviation="24" flood-color="${palette.deep}" flood-opacity=".22" />
        </filter>
      </defs>
      <rect width="1200" height="1200" fill="url(#bg)" />
      <rect width="1200" height="1200" fill="url(#grid)" />
      <circle cx="1010" cy="120" r="330" fill="#fff" opacity=".18" />
      <circle cx="120" cy="1030" r="280" fill="${palette.accent}" opacity=".1" />
      <g font-family="Arial, Helvetica, sans-serif">
        ${art}
        <g transform="translate(56 56)">
          <rect width="196" height="48" rx="24" fill="${palette.deep}" opacity=".9" />
          <text x="98" y="32" text-anchor="middle" font-size="19" letter-spacing="3" font-weight="700" fill="#fff">FOTO DEMO</text>
        </g>
        <g transform="translate(972 56)">
          <rect width="172" height="48" rx="24" fill="#fff" opacity=".82" />
          <text x="86" y="32" text-anchor="middle" font-size="20" letter-spacing="2" font-weight="700" fill="${palette.deep}">${variant + 1} / 3</text>
        </g>
        <g transform="translate(52 958)" filter="url(#shadow)">
          <rect width="640" height="184" rx="28" fill="#fff" opacity=".9" />
          <text x="30" y="50" font-size="22" letter-spacing="4" font-weight="700" fill="${palette.deep}" opacity=".6">${esc(spec.brand.toUpperCase())}</text>
          <text x="30" y="100" font-size="38" font-weight="800" fill="${palette.deep}">${esc(spec.title)}</text>
          <text x="30" y="143" font-size="24" fill="${palette.deep}" opacity=".65">${esc(spec.subtitle)}</text>
          <rect x="30" y="158" width="88" height="6" rx="3" fill="${palette.accent}" />
        </g>
      </g>
    </svg>
  `;
}

export function demoProductGallery(productId: string, spec: DemoGallerySpec): ProductImage[] {
  const palette: DemoPalette = { ...DEFAULT_PALETTES[spec.kind], ...spec.palette };
  const art = ART_BY_KIND[spec.kind];

  return SHOT_LABELS.map((label, index) => ({
    id: `img-${productId}-${index + 1}`,
    product_id: productId,
    url: dataUrl(frame(spec, palette, index, art(palette, spec, index))),
    alt: `${spec.brand} ${spec.title} - ${label}`,
    sort_order: index,
    is_primary: index === 0,
  }));
}
