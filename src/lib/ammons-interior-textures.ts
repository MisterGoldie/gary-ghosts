import * as THREE from "three";

// Small, repeatable hand-drawn surface patterns. Created only after entering the house.
type Paint = (ctx: CanvasRenderingContext2D, random: () => number) => void;

function paint(draw: Paint, grain = 14) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  let seed = 3860;
  function random() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  ctx.save();
  draw(ctx, random);
  ctx.restore();
  if (grain) {
    const pixels = ctx.getImageData(0, 0, 512, 512);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = (random() - 0.5) * grain;
      for (let c = i; c < i + 3; c++) pixels.data[c] += noise;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function bookPage(text: string, family: string, title: boolean) {
  return paint(ctx => {
    ctx.fillStyle = "#f1dfb8";
    ctx.fillRect(0, 0, 512, 512);
    ctx.font = title ? `700 57px ${family}, cursive` : `500 30px ${family}, cursive`;
    ctx.fillStyle = title ? "#782820" : "#362319";
    ctx.textAlign = title ? "center" : "left";
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? line + " " + word : word;
      if (line && ctx.measureText(next).width > 436) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    const spacing = Math.min(title ? 64 : 36, 428 / lines.length);
    const top = title ? 275 - (lines.length - 1) * spacing / 2 : 60;
    lines.forEach((value, index) => ctx.fillText(value, title ? 256 : 38, top + index * spacing, 436));
  }, 0);
}

function fadeEdges(ctx: CanvasRenderingContext2D) {
  const shade = ctx.createLinearGradient(0, 0, 0, 512);
  shade.addColorStop(0, "#180f09ad");
  shade.addColorStop(0.12, "#23150f0d");
  shade.addColorStop(0.78, "#261f1300");
  shade.addColorStop(1, "#1b110bd6");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 512, 512);
}

const wallpaper: Paint = (ctx, random) => {
  ctx.fillStyle = "#ad9974";
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 513; x += 64) {
      ctx.save();
      ctx.translate(x + (y % 128 ? 0 : 32), y + 32);
      ctx.fillStyle = "#544b36a8";
      ctx.strokeStyle = "#66573e9c";
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.beginPath();
        ctx.moveTo(0, 32);
        ctx.bezierCurveTo(2, 10, 32, 18, 32, 0);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(3 + i * 6, -12 + i * 7, 3.3, 10, 0.3 + i * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = "rgba(70,47,20,0.065)";
    ctx.fillRect(random() * 512, random() * 512, 1 + random() * 8, random() * 85);
  }
  fadeEdges(ctx);
};

const wood: Paint = (ctx, random) => {
  ctx.fillStyle = "#2a1915";
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    ctx.fillStyle = ["#915d3f", "#835036", "#784832", "#9e6846"][Math.floor(random() * 4)];
    ctx.fillRect(0, y + 1, 512, 30);
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = i % 3 ? "#4e2a1a30" : "#f6cf921c";
      ctx.fillRect(random() * 612 - 100, y + 1 + random() * 29, random() * 110, 1);
    }
    const seam = 45 + random() * 420;
    ctx.fillStyle = "#321f16";
    ctx.fillRect(seam, y, 2, 32);
    for (const offset of [6, 23]) ctx.fillRect(seam + 6, y + offset, 2, 2);
  }
};

const rug: Paint = (ctx, random) => {
  ctx.fillStyle = "#803429";
  ctx.fillRect(0, 0, 512, 512);
  const colors = ["#cfad6a", "#303f42", "#9c5136", "#dfc08b"];
  for (const [i, margin] of [5, 12, 25, 40, 46, 62, 67].entries()) {
    ctx.strokeStyle = colors[i % 4];
    ctx.lineWidth = i === 2 ? 23 : 4;
    ctx.strokeRect(margin, margin, 512 - margin * 2, 512 - margin * 2);
  }
  function motif(x: number, y: number, size: number, color: string) {
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = i < 2 ? color : i === 2 ? "#394547" : "#cc975c";
      const r = size * [1, 1, 0.67, 0.32][i];
      ctx.fillRect(-r, -r, r * 2, r * 2);
    }
    ctx.restore();
  }
  for (let i = 26; i < 500; i += 23) {
    for (const edge of [26, 486]) {
      motif(i, edge, 5, "#efd096");
      motif(edge, i, 5, "#efd096");
    }
  }
  for (let x = 96; x <= 416; x += 32) for (let y = 96; y <= 416; y += 32) {
    motif(x, y, 6, random() < 0.5 ? "#b97249" : "#ce995d");
  }
  motif(256, 256, 110, "#2d3b3d");
  motif(256, 256, 67, "#c18b50");
  motif(256, 256, 36, "#843629");
  for (const x of [122, 390]) for (const y of [122, 390]) motif(x, y, 25, "#e5bd77");
  for (let y = 0; y < 512; y += 3) {
    ctx.fillStyle = "#26150e26";
    ctx.fillRect(0, y, 512, 1);
  }
};

// A misty view for window panes. Leave the moon to the painting over the mantel.
const landscape: Paint = (ctx, random) => {
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#374759");
  sky.addColorStop(0.59, "#c5d8d6");
  sky.addColorStop(1, "#677781");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);
  function limb(x: number, y: number, angle: number, length: number, depth: number) {
    const ex = x + Math.sin(angle) * length;
    const ey = y - Math.cos(angle) * length;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.lineWidth = Math.max(0.9, length * 0.13);
    ctx.stroke();
    if (!depth) return;
    for (const sign of [-1, 1]) limb(ex, ey, angle + sign * random() * 0.85, length * (0.54 + random() * 0.35), depth - 1);
  }
  for (let i = 0; i < 13; i++) {
    ctx.strokeStyle = i < 10 ? "#48576378" : "#303e49";
    limb(random() * 512, 435, random() * 0.4 - 0.2, 35 + random() * 60, 5);
  }
  ctx.fillStyle = "#243139";
  ctx.beginPath();
  ctx.moveTo(0, 384);
  ctx.bezierCurveTo(170, 325, 240, 465, 512, 345);
  ctx.lineTo(512, 512);
  ctx.lineTo(0, 512);
  ctx.fill();
  ctx.strokeStyle = "#16212a";
  ctx.lineCap = "round";
  limb(80, 465, 0.12, 167, 7);
  limb(463, 480, -0.08, 110, 6);
  const mist = ctx.createLinearGradient(0, 120, 0, 445);
  mist.addColorStop(0, "#a6b9c500");
  mist.addColorStop(0.58, "#b4c9d585");
  mist.addColorStop(1, "#5a7a8d00");
  ctx.fillStyle = mist;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = "#d7e1e424";
    ctx.fillRect(random() * 512, random() * 410, 1 + random() * 3, random() * 100);
  }
};

const concrete: Paint = (ctx, random) => {
  ctx.fillStyle = "#847967";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const x = random() * 512, y = random() * 512;
    const stain = ctx.createRadialGradient(x, y, 0, x, y, 10 + random() * 60);
    stain.addColorStop(0, "#24212659");
    stain.addColorStop(1, "#24212600");
    ctx.fillStyle = stain;
    ctx.fillRect(x - 70, y - 70, 140, 140);
  }
  for (let i = 0; i < 14; i++) {
    let x = random() * 512, y = random() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 20; j++) {
      x += random() * 9 - (i % 2 ? 8 : 1);
      y += random() * 14 - 5;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "#21181880";
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }
  fadeEdges(ctx);
};

function masonry(tile: boolean): Paint {
  return (ctx, random) => {
    ctx.fillStyle = tile ? "#806e57" : "#45403d";
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 8; col++) {
      ctx.fillStyle = tile ? ((row + col) % 2 ? "#cec5a8" : "#495456") : ["#85796b", "#776d61", "#80756c"][Math.floor(random() * 3)];
      ctx.fillRect(tile ? col * 64 : col * 128 + row % 2 * 64, row * 64, tile ? 62 : 125, 61);
    }
    if (!tile) fadeEdges(ctx);
  };
}

function footprint(mirror: boolean) {
  return paint((ctx, random) => {
    if (mirror) { ctx.translate(512, 0); ctx.scale(-1, 1); }
    ctx.fillStyle = "#fff";
    function pad(x: number, y: number, w: number, h: number, angle = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
      ctx.fill();
    }
    pad(262, 408, 116, 78);
    pad(158, 285, 57, 122, -0.35);
    pad(230, 173, 169, 70, -0.16);
    pad(362, 55, 55, 40);
    for (let i = 0; i < 4; i++) pad(267 - 68 * i, 50 + i * 14, 34 - i * 3, 29 - i * 3);
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 3200; i++) {
      ctx.globalAlpha = random() * 0.85;
      pad(random() * 512, random() * 512, 1 + random() * 8, 1 + random() * 4);
    }
  }, 0);
}

export function tornPaperMask() {
  return paint((ctx, random) => {
    // Frayed edges, two missing corners and narrow tears through the stock.
    const edge = [[5, 36], [49, 5], [354, 6], [359, 30], [364, 6], [506, 5],
      [507, 182], [468, 198], [506, 191], [505, 449], [432, 499],
      [337, 506], [349, 461], [330, 503], [126, 504], [57, 492],
      [6, 504], [5, 326], [65, 312], [7, 315], [5, 36]];
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    for (let i = 1; i < edge.length; i++) {
      const [x, y] = edge[i - 1], [u, v] = edge[i];
      const steps = Math.ceil(Math.hypot(u - x, v - y) / 2);
      for (let j = 0; j < steps; j++) {
        ctx.lineTo(x + (u - x) * j / steps + random() * 5, y + (v - y) * j / steps + random() * 5);
      }
    }
    ctx.fill();
  }, 0);
}

export function interiorPatterns() {
  return {
    leftFoot: footprint(false), rightFoot: footprint(true),
    wallpaper: paint(wallpaper), wood: paint(wood), rug: paint(rug, 36),
    landscape: paint(landscape, 10), concrete: paint(concrete, 37),
    tile: paint(masonry(true)), brick: paint(masonry(false), 32),
    spot: paint(ctx => {
      const gradient = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
      gradient.addColorStop(0, "#fff");
      gradient.addColorStop(0.38, "#ffffff61");
      gradient.addColorStop(1, "#ffffff00");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 512);
    }, 0),
  };
}
