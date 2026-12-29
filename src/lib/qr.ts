// A small QR code writer for campaign links: byte text, medium correction,
// up to 213 letters. The rules are those of ISO/IEC 18004.
const correction = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const blocksOf = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const totalBytes = (version: number) => {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const marks = Math.floor(version / 7) + 2;
    bits -= (25 * marks - 10) * marks - 55;
    if (version >= 7) bits -= 36;
  }
  return Math.floor(bits / 8);
};
const dataBytes = (version: number) => totalBytes(version) - correction[version] * blocksOf[version];

function multiply(x: number, y: number) {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = ((z << 1) ^ ((z >>> 7) * 0x11d)) ^ (((y >>> i) & 1) * x);
  return z;
}
function divisor(degree: number) {
  const result = Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) result[j] = multiply(result[j], root) ^ (result[j + 1] ?? 0);
    root = multiply(root, 2);
  }
  return result;
}
function remainder(data: number[], by: number[]) {
  const result = by.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    by.forEach((value, i) => { result[i] ^= multiply(value, factor); });
  }
  return result;
}

const masks: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Rows of dark (true) and light squares, or null when the text is too long. */
export function qrSquares(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 1;
  while (version <= 10 && bytes.length + (version < 10 ? 2 : 3) > dataBytes(version)) version++;
  if (version > 10) return null;

  // The text: kind, length, letters, then padding.
  const bits: number[] = [];
  const add = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  add(4, 4);
  add(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) add(byte, 8);
  const room = dataBytes(version) * 8;
  add(0, Math.min(4, room - bits.length));
  add(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) add(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));

  // Blocks with their correction bytes, woven together.
  const count = blocksOf[version], total = totalBytes(version), shortBlocks = count - (total % count);
  const shortData = Math.floor(total / count) - correction[version], by = divisor(correction[version]);
  const blocks: { data: number[]; extra: number[] }[] = [];
  for (let i = 0, at = 0; i < count; i++) {
    const part = data.slice(at, at + shortData + (i < shortBlocks ? 0 : 1));
    at += part.length;
    blocks.push({ data: part, extra: remainder(part, by) });
  }
  const woven: number[] = [];
  for (let i = 0; i <= shortData; i++) for (const block of blocks) if (i < block.data.length) woven.push(block.data[i]);
  for (let i = 0; i < correction[version]; i++) for (const block of blocks) woven.push(block.extra[i]);

  const size = version * 4 + 17;
  const dark = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, on: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y][x] = on; fixed[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const far = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, far !== 2 && far !== 4);
    }
  const marks = Math.floor(version / 7) + 2, step = version === 1 ? 0 : Math.ceil((version * 4 + 4) / (marks * 2 - 2)) * 2;
  const places = version === 1 ? [] : [6, ...Array.from({ length: marks - 1 }, (_, i) => size - 7 - step * (marks - 2 - i))];
  for (const [i, cx] of places.entries()) for (const [j, cy] of places.entries()) {
    if ((i === 0 && j === 0) || (i === 0 && j === places.length - 1) || (i === places.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const line = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const on = ((line >>> i) & 1) === 1, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, on);
      set(b, a, on);
    }
  }
  const format = (mask: number) => {
    let rest = mask; // Medium correction is written as 00.
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const line = ((mask << 10) | rest) ^ 0x5412, on = (i: number) => ((line >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, on(i));
    set(8, 7, on(6)); set(8, 8, on(7)); set(7, 8, on(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, on(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, on(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, on(i));
    set(8, size - 8, true);
  };
  format(0);
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let up = 0; up < size; up++) for (let side = 0; side < 2; side++) {
      const x = right - side, y = ((right + 1) & 2) === 0 ? size - 1 - up : up;
      if (fixed[y][x] || at >= woven.length * 8) continue;
      dark[y][x] = ((woven[at >>> 3] >>> (7 - (at & 7))) & 1) === 1;
      at++;
    }
  }
  const flip = (mask: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && masks[mask](x, y)) dark[y][x] = !dark[y][x]; };
  let best = 0, least = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    flip(mask); format(mask);
    const score = penalty(dark);
    if (score < least) { least = score; best = mask; }
    flip(mask);
  }
  flip(best); format(best);
  return dark;
}
/** How hard the pattern is to read: long runs, blocks and false corners. */
function penalty(dark: boolean[][]) {
  const size = dark.length;
  let score = 0, on = 0;
  for (const turned of [false, true]) for (let a = 0; a < size; a++) {
    const line = Array.from({ length: size }, (_, b) => turned ? dark[b][a] : dark[a][b]);
    for (let b = 0, run = 0; b < size; b++) {
      run = b && line[b] === line[b - 1] ? run + 1 : 1;
      if (run === 5) score += 3; else if (run > 5) score += 1;
    }
    const text = line.map(Number).join("");
    for (let b = 0; b + 11 <= size; b++) if (["10111010000", "00001011101"].includes(text.slice(b, b + 11))) score += 40;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (dark[y][x]) on++;
    if (x && y && dark[y][x] === dark[y - 1][x] && dark[y][x] === dark[y][x - 1] && dark[y][x] === dark[y - 1][x - 1]) score += 3;
  }
  return score + Math.floor(Math.abs(on * 20 - size * size * 10) / (size * size)) * 10;
}
/** One SVG path of the dark squares, with the four quiet squares around it. */
export function qrPath(text: string): { size: number; path: string } | null {
  const squares = qrSquares(text);
  return squares && { size: squares.length + 8, path: squares.flatMap((row, y) => row.flatMap((on, x) => on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])).join("") };
}
