import {
    GRID,
    DIRS,
    createSim,
    stepSim,
    decodeGhostToken
} from "../../assets/goose/sim.js";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
const STRIDE = CARD_WIDTH + 1; // +1 filter byte (0) per scanline

// Blood palette base slots (indices 0..6); indices 7+ hold the muted -> text fade ramp.
const BASE_RGB = [
    [0x0a, 0x0a, 0x0a], // 0 ground   #0a0a0a
    [0x11, 0x11, 0x11], // 1 surface  #111111
    [0x26, 0x26, 0x26], // 2 hairline #262626
    [0xf2, 0xf2, 0xf2], // 3 text     #f2f2f2
    [0x8a, 0x8a, 0x8a], // 4 muted    #8a8a8a
    [0xdc, 0x1f, 0x3a], // 5 accent   #dc1f3a
    [0xff, 0x5c, 0x72]  // 6 golden   #ff5c72
];

const C_GROUND = 0;
const C_SURFACE = 1;
const C_HAIRLINE = 2;
const C_TEXT = 3;
const C_MUTED = 4;
const C_ACCENT = 5;

const FADE_STEPS = 25;
const FADE_START_INDEX = BASE_RGB.length;
const PALETTE_RGB = buildPaletteRgb();

function buildPaletteRgb() {
    const out = BASE_RGB.map((c) => c.slice());
    const from = BASE_RGB[4]; // muted
    const to = BASE_RGB[3];   // text
    for (let i = 0; i < FADE_STEPS; i++) {
        const t = i / (FADE_STEPS - 1);
        out.push([
            Math.round(from[0] + (to[0] - from[0]) * t),
            Math.round(from[1] + (to[1] - from[1]) * t),
            Math.round(from[2] + (to[2] - from[2]) * t)
        ]);
    }
    return out;
}

// Hand-made 5×7 bitmap font (rows top -> bottom, 5 bits per row, MSB = left column).
const GLYPH_ROWS = {
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
    H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
    K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
    X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
    "·": ["00000", "00000", "00000", "00100", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "00000", "00100"],
    ":": ["00000", "00000", "00100", "00000", "00100", "00000", "00000"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"]
};

const FONT_BITS = Object.create(null);
for (const key of Object.keys(GLYPH_ROWS)) {
    FONT_BITS[key] = GLYPH_ROWS[key].map((row) => parseInt(row, 2));
}

const CRC_TABLE = buildCrcTable();

function buildCrcTable() {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c >>> 0;
    }
    return table;
}

function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
    const chunk = new Uint8Array(12 + data.length);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length >>> 0, false);
    for (let i = 0; i < 4; i++) {
        chunk[4 + i] = type.charCodeAt(i);
    }
    chunk.set(data, 8);
    dv.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
    return chunk;
}

async function deflateBytes(bytes) {
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    const reader = cs.readable.getReader();

    const writeAll = (async () => {
        await writer.write(bytes);
        await writer.close();
    })();

    const parts = [];
    let total = 0;
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        parts.push(value);
        total += value.length;
    }
    await writeAll;

    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
        out.set(parts[i], offset);
        offset += parts[i].length;
    }
    return out;
}

function fillRect(buf, x, y, w, h, colorIndex) {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(CARD_WIDTH, x + w);
    const y1 = Math.min(CARD_HEIGHT, y + h);
    if (x1 <= x0 || y1 <= y0) return;
    for (let row = y0; row < y1; row++) {
        const start = row * STRIDE + 1 + x0;
        buf.fill(colorIndex, start, start + (x1 - x0));
    }
}

function strokeRect(buf, x, y, w, h, thickness, colorIndex) {
    fillRect(buf, x, y, w, thickness, colorIndex);
    fillRect(buf, x, y + h - thickness, w, thickness, colorIndex);
    fillRect(buf, x, y, thickness, h, colorIndex);
    fillRect(buf, x + w - thickness, y, thickness, h, colorIndex);
}

function drawText(buf, text, x, y, scale, colorIndex) {
    const str = String(text).toUpperCase();
    const advance = 6 * scale;
    for (let i = 0; i < str.length; i++) {
        const glyph = FONT_BITS[str[i]] || FONT_BITS[" "];
        const gx = x + i * advance;
        for (let r = 0; r < 7; r++) {
            const bits = glyph[r];
            if (!bits) continue;
            for (let c = 0; c < 5; c++) {
                if (bits & (16 >> c)) {
                    fillRect(buf, gx + c * scale, y + r * scale, scale, scale, colorIndex);
                }
            }
        }
    }
}

function drawBoard(buf, path, apples, head) {
    const cell = 30;
    const size = cell * 16; // 480
    const bx = 656;
    const by = 75;

    fillRect(buf, bx, by, size, size, C_SURFACE);
    strokeRect(buf, bx - 1, by - 1, size + 2, size + 2, 1, C_HAIRLINE);

    // 16×16 grid hairlines (1px lines inside the board area).
    for (let g = 1; g < 16; g++) {
        fillRect(buf, bx + g * cell, by, 1, size, C_HAIRLINE);
        fillRect(buf, bx, by + g * cell, size, 1, C_HAIRLINE);
    }

    // Full path as squares fading from muted to text colour.
    const n = path ? path.length : 0;
    let lastCellKey = -1;
    for (let i = 0; i < n; i++) {
        const p = path[i];
        if (!p || p.x < 0 || p.y < 0 || p.x >= 16 || p.y >= 16) continue;
        const key = p.y * 16 + p.x;
        if (key === lastCellKey) continue;
        lastCellKey = key;
        const t = n > 1 ? i / (n - 1) : 1;
        const colorIdx = FADE_START_INDEX + Math.round(t * (FADE_STEPS - 1));
        fillRect(buf, bx + p.x * cell + 5, by + p.y * cell + 5, cell - 10, cell - 10, colorIdx);
    }

    // Apples eaten as small accent squares.
    for (let i = 0; i < (apples ? apples.length : 0); i++) {
        const a = apples[i];
        if (!a || a.x < 0 || a.y < 0 || a.x >= 16 || a.y >= 16) continue;
        fillRect(buf, bx + a.x * cell + 11, by + a.y * cell + 11, cell - 22, cell - 22, C_ACCENT);
    }

    // Head in accent.
    const h = head || (path && path.length ? path[path.length - 1] : null);
    if (h && h.x >= 0 && h.y >= 0 && h.x < 16 && h.y < 16) {
        fillRect(buf, bx + h.x * cell + 2, by + h.y * cell + 2, cell - 4, cell - 4, C_ACCENT);
    }
}

// Reconstruct path + eaten apples from a stored ghost token via deterministic sim stepping.
export function buildPathFromGhost(mode, day, token) {
    const decoded = decodeGhostToken(token);
    const ghostRulesVersion = decoded && (decoded.rulesVersion === 2 || decoded.rulesVersion === 1) ? decoded.rulesVersion : 1;
    const sim = createSim({ mode: mode, day: String(day || ""), rulesVersion: ghostRulesVersion });
    if (!decoded) {
        return { path: sim.path.slice(), apples: [] };
    }
    const turns = decoded.turns || [];
    const endTick = Math.min(20000, Math.max(0, decoded.endTick || 0));
    let turnIdx = 0;

    for (let k = 0; k < endTick && !sim.over; k++) {
        let inputDir = null;
        while (turnIdx < turns.length && turns[turnIdx].tick <= sim.ticks) {
            inputDir = turns[turnIdx].dir;
            turnIdx++;
        }
        stepSim(sim, inputDir);
    }

    return {
        path: sim.path.slice(),
        apples: sim.traceApples.map(function (a) { return { x: a.x, y: a.y, golden: Boolean(a.golden) }; })
    };
}

// options: { mode, day, tag, score, timeMs, neck, rank, dailyNumber, path, apples }
export async function drawCardPng(options) {
    const tStart = performance.now();
    const opts = options || {};
    const isSprint = opts.mode === "sprint";
    const tag = String(opts.tag || "???").toUpperCase().slice(0, 3);
    const rank = Math.max(1, Math.round(Number(opts.rank) || 1));
    const dailyNo = Math.max(1, Math.round(Number(opts.dailyNumber) || 1));

    // Draw straight into filtered scanline storage (filter byte 0 is already zero-initialized).
    const raw = new Uint8Array(STRIDE * CARD_HEIGHT);
    const indices = raw;

    // Outer hairline frame + left accent tick.
    strokeRect(indices, 24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48, 1, C_HAIRLINE);
    fillRect(indices, 64, 86, 6, 48, C_ACCENT);

    // Left column text (scale 6–10).
    drawText(indices, "APPLEGEESE", 84, 92, 6, C_TEXT);
    drawText(indices, tag, 64, 184, 10, C_ACCENT);
    const subLine = isSprint ? "#" + rank + " SPRINT" : "#" + rank + " DAILY #" + dailyNo;
    drawText(indices, subLine, 64, 292, 6, C_TEXT);

    const metricText = isSprint
        ? (Math.max(0, Math.round(Number(opts.timeMs) || 0)) / 1000).toFixed(2) + "s"
        : String(Math.max(0, Math.round(Number(opts.score) || 0)));
    drawText(indices, metricText, 64, 372, 10, C_TEXT);
    drawText(indices, "APPLEGEESE.COM", 64, 526, 6, C_MUTED);

    // Right side 16×16 board.
    let path = opts.path;
    let apples = opts.apples;
    if ((!path || !path.length) && opts.ghost) {
        const built = buildPathFromGhost(opts.mode, opts.day, opts.ghost);
        path = built.path;
        apples = built.apples;
    }
    drawBoard(indices, path || [], apples || [], opts.head || null);

    const tDraw = performance.now();

    // Compress scanlines with zlib deflate (CompressionStream("deflate")).
    const idat = await deflateBytes(raw);

    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, CARD_WIDTH, false);
    dv.setUint32(4, CARD_HEIGHT, false);
    ihdr[8] = 8;  // bit depth 8
    ihdr[9] = 3;  // indexed colour (palette)
    ihdr[10] = 0; // compression
    ihdr[11] = 0; // filter
    ihdr[12] = 0; // interlace

    const plte = new Uint8Array(PALETTE_RGB.length * 3);
    for (let i = 0; i < PALETTE_RGB.length; i++) {
        plte[i * 3] = PALETTE_RGB[i][0];
        plte[i * 3 + 1] = PALETTE_RGB[i][1];
        plte[i * 3 + 2] = PALETTE_RGB[i][2];
    }

    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const cIHDR = pngChunk("IHDR", ihdr);
    const cPLTE = pngChunk("PLTE", plte);
    const cIDAT = pngChunk("IDAT", idat);
    const cIEND = pngChunk("IEND", new Uint8Array(0));

    const png = new Uint8Array(sig.length + cIHDR.length + cPLTE.length + cIDAT.length + cIEND.length);
    let pos = 0;
    for (const part of [sig, cIHDR, cPLTE, cIDAT, cIEND]) {
        png.set(part, pos);
        pos += part.length;
    }

    const tEnd = performance.now();
    return {
        png: png,
        drawMs: tDraw - tStart,
        encodeMs: tEnd - tDraw,
        totalMs: tEnd - tStart
    };
}
