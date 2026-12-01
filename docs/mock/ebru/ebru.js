// Procedural ebru (Turkish paper marbling) after Jaffer and Lu, "Mathematical
// Marbling" (2012): ink drops push the existing ink outward, and tines pulled
// across the size drag it along their line. Every image in the guides is one
// run of this file with a fixed seed, rendered once and inlined.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Marble {
  constructor(w, h, ground) {
    this.w = w; this.h = h; this.ground = ground; this.drops = [];
    this.maxEdge = Math.max(w, h) / 90;
  }
  refine() {
    const m = this.maxEdge;
    for (const d of this.drops) {
      const p = d.pts, out = [];
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i], y = p[i + 1];
        const j = (i + 2) % p.length;
        const nx = p[j], ny = p[j + 1];
        out.push(x, y);
        const len = Math.hypot(nx - x, ny - y);
        if (len > m && p.length < 60000) {
          const k = Math.ceil(len / m);
          for (let s = 1; s < k; s++) out.push(x + (nx - x) * s / k, y + (ny - y) * s / k);
        }
      }
      d.pts = out;
    }
  }
  drop(cx, cy, r, color, n = 240) {
    const r2 = r * r;
    for (const d of this.drops) {
      const p = d.pts;
      for (let i = 0; i < p.length; i += 2) {
        const dx = p[i] - cx, dy = p[i + 1] - cy;
        const q = dx * dx + dy * dy || 1e-6;
        const f = Math.sqrt(1 + r2 / q);
        p[i] = cx + dx * f; p[i + 1] = cy + dy * f;
      }
    }
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    this.drops.push({ pts, color });
  }
  // A comb of parallel tines along direction (mx, my), spaced `space`,
  // offset `phase`; each pulls ink by `alpha` and falls off with `lambda`.
  comb(mx, my, space, phase, alpha, lambda) {
    this.refine();
    const len = Math.hypot(mx, my); mx /= len; my /= len;
    const nx = -my, ny = mx;
    for (const d of this.drops) {
      const p = d.pts;
      for (let i = 0; i < p.length; i += 2) {
        const t = p[i] * nx + p[i + 1] * ny - phase;
        const m = ((t % space) + space) % space;
        const dist = Math.min(m, space - m);
        const z = alpha * lambda / (dist + lambda);
        p[i] += z * mx; p[i + 1] += z * my;
      }
    }
  }
  // One stylus line through (bx, by) along (mx, my).
  line(bx, by, mx, my, alpha, lambda) {
    this.refine();
    const len = Math.hypot(mx, my); mx /= len; my /= len;
    const nx = -my, ny = mx;
    for (const d of this.drops) {
      const p = d.pts;
      for (let i = 0; i < p.length; i += 2) {
        const dist = Math.abs((p[i] - bx) * nx + (p[i + 1] - by) * ny);
        const z = alpha * lambda / (dist + lambda);
        p[i] += z * mx; p[i + 1] += z * my;
      }
    }
  }
  wave(ampX, periodY, ampY, periodX) {
    this.refine();
    for (const d of this.drops) {
      const p = d.pts;
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i], y = p[i + 1];
        p[i] = x + ampX * Math.sin((2 * Math.PI * y) / periodY);
        p[i + 1] = y + ampY * Math.sin((2 * Math.PI * x) / periodX);
      }
    }
  }
  swirl(cx, cy, turns, lambda) {
    this.refine();
    for (const d of this.drops) {
      const p = d.pts;
      for (let i = 0; i < p.length; i += 2) {
        const dx = p[i] - cx, dy = p[i + 1] - cy;
        const dist = Math.hypot(dx, dy);
        const th = turns * Math.PI * 2 * Math.exp(-dist / lambda);
        const c = Math.cos(th), s = Math.sin(th);
        p[i] = cx + dx * c - dy * s; p[i + 1] = cy + dx * s + dy * c;
      }
    }
  }
  paint(ctx, dark) {
    ctx.fillStyle = dark ? DARK_GROUND : this.ground; ctx.fillRect(0, 0, this.w, this.h);
    for (const d of this.drops) {
      const p = d.pts;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      ctx.closePath(); ctx.fillStyle = dark ? (DARK[d.color] || d.color) : d.color; ctx.fill();
    }
  }
}

const INK = {
  indigo: "#26357a", deep: "#1b2556", ochre: "#c18b33", madder: "#b0566b",
  slate: "#5e6c79", celadon: "#a7c2b4", rose: "#d9a3a8", sand: "#e1c98f", pale: "#dfe4e6",
};
const GROUND = "#eef0ec";

// The same sheet floated on çivit-dyed paper, for the dark scheme: every ink
// keeps its place in the pattern and takes the colour it would have there.
const DARK = {
  [INK.indigo]: "#4a60c4", [INK.deep]: "#0a0f2e", [INK.ochre]: "#dba443", [INK.madder]: "#c45d78",
  [INK.slate]: "#7a87a6", [INK.celadon]: "#78a894", [INK.rose]: "#e2a2ad", [INK.sand]: "#e6cb86", [INK.pale]: "#27325f",
};
const DARK_GROUND = "#161f47";

// Battal: stones of ink thrown and left to spread. The ground of every other pattern.
function battal(m, r, palette, count, minR, maxR) {
  for (let i = 0; i < count; i++) {
    const x = r() * m.w * 1.3 - m.w * 0.15, y = r() * m.h * 1.3 - m.h * 0.15;
    m.drop(x, y, minR + r() * (maxR - minR), palette[Math.floor(r() * palette.length)]);
  }
}

const PATTERNS = {
  battal(m, r) {
    battal(m, r, [INK.indigo, INK.ochre, INK.slate, INK.madder, INK.celadon, INK.pale, INK.indigo, INK.sand], 260, m.w * 0.025, m.w * 0.075);
  },
  tarakli(m, r) {
    battal(m, r, [INK.indigo, INK.sand, INK.slate, INK.madder, INK.pale], 160, m.w * 0.03, m.w * 0.08);
    m.comb(0, 1, m.w / 9, 0, m.h * 0.12, m.w * 0.02);
  },
  gelgit(m, r) {
    battal(m, r, [INK.deep, INK.ochre, INK.celadon, INK.indigo, INK.pale, INK.madder], 140, m.w * 0.03, m.w * 0.08);
    m.comb(0, 1, m.w / 8, 0, m.h * 0.14, m.w * 0.02);
    m.comb(0, -1, m.w / 8, m.w / 16, m.h * 0.14, m.w * 0.02);
    m.comb(1, 0, m.h / 22, 0, m.w * 0.05, m.h * 0.006);
  },
  sal(m, r) {
    battal(m, r, [INK.madder, INK.indigo, INK.sand, INK.slate, INK.rose, INK.pale], 140, m.w * 0.03, m.w * 0.08);
    m.comb(0, 1, m.w / 8, 0, m.h * 0.12, m.w * 0.02);
    m.comb(0, -1, m.w / 8, m.w / 16, m.h * 0.12, m.w * 0.02);
    m.wave(m.w * 0.05, m.h / 4, 0, 1);
  },
  bulbul(m, r) {
    battal(m, r, [INK.indigo, INK.celadon, INK.ochre, INK.slate, INK.pale, INK.deep], 140, m.w * 0.03, m.w * 0.08);
    m.comb(0, 1, m.w / 8, 0, m.h * 0.12, m.w * 0.02);
    m.comb(1, 0, m.h / 10, 0, m.w * 0.1, m.h * 0.015);
    const cols = 3, rows = 4;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const cx = (i + 0.5 + (j % 2) * 0.5) * m.w / cols, cy = (j + 0.5) * m.h / rows;
      m.swirl(cx, cy, (i + j) % 2 ? 1.1 : -1.1, m.w * 0.08);
    }
  },
  hatip(m, r) {
    battal(m, r, [INK.pale, INK.celadon, INK.sand, INK.pale, INK.slate], 120, m.w * 0.03, m.w * 0.08);
    const centers = [[0.3, 0.22], [0.72, 0.4], [0.32, 0.62], [0.7, 0.84], [0.1, 0.9], [0.92, 0.1]];
    const rings = [INK.indigo, INK.rose, INK.deep, INK.ochre, INK.madder];
    for (const [fx, fy] of centers) {
      const cx = fx * m.w, cy = fy * m.h;
      let rad = m.w * 0.09;
      for (let k = 0; k < rings.length; k++) {
        m.drop(cx, cy, rad, rings[(k + Math.floor(fx * 10)) % rings.length]);
        rad *= 0.62;
      }
    }
    // One stylus stroke through each flower pulls it into a tulip.
    for (const [fx, fy] of centers) m.line(fx * m.w, fy * m.h, 0, 1, m.h * 0.07, m.w * 0.012);
  },
  // The endpaper of the title spread: a battal ground with hatip hearts thrown
  // into it, after the heart the language already wears.
  endpaper(m, r) {
    battal(m, r, [INK.indigo, INK.slate, INK.celadon, INK.pale, INK.deep, INK.sand, INK.pale], 300, m.w * 0.02, m.w * 0.06);
    m.comb(0, 1, m.w / 7, 0, m.h * 0.05, m.w * 0.02);
    const rings = [INK.madder, INK.pale, INK.ochre, INK.madder, INK.deep];
    for (let k = 0; k < 9; k++) {
      const cx = (0.15 + r() * 0.7) * m.w, cy = (0.08 + (k / 9) * 0.86) * m.h;
      let rad = m.w * (0.06 + r() * 0.03);
      for (let j = 0; j < rings.length; j++) { m.drop(cx, cy, rad, rings[(j + k) % rings.length]); rad *= 0.6; }
      m.line(cx, cy, 0, 1, m.h * 0.04, m.w * 0.01);
    }
  },
};

// The paper: a faint grain, so the ink reads as lying on a sheet.
function grain(ctx, w, h, r) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * 14;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function renderEbru(canvas, name, seed, dark = false) {
  const ctx = canvas.getContext("2d");
  const m = new Marble(canvas.width, canvas.height, GROUND);
  PATTERNS[name](m, rng(seed));
  m.paint(ctx, dark);
  grain(ctx, canvas.width, canvas.height, rng(seed + 1));
}

// The set the guides inline: name, width, height, seed. Seeds are 1000 + 77 * index.
const SHEETS = [["battal", 960, 640], ["tarakli", 960, 640], ["gelgit", 960, 640], ["sal", 960, 640],
  ["bulbul", 960, 640], ["hatip", 960, 640], ["endpaper", 720, 1080]].map(([n, w, h], i) => [n, w, h, 1000 + i * 77]);
