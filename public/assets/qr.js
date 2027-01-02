/* Minimal QR encoder: byte mode, ECC level M, versions 1-4 (single block). */
(function (g) {
  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function rs(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) { const ng = new Array(gen.length + 1).fill(0); gen.forEach((c, j) => { ng[j] ^= c; ng[j + 1] ^= mul(c, EXP[i]); }); gen = ng; }
    const r = new Array(n).fill(0);
    for (const b of data) { const f = b ^ r[0]; r.shift(); r.push(0); if (f) gen.slice(1).forEach((c, j) => { r[j] ^= mul(c, f); }); }
    return r;
  }
  // [data codewords, ecc codewords, alignment centre] for ECC M, versions 1..4
  const VER = [null, [16, 10, 0], [28, 16, 18], [44, 26, 22], [64, 18, 26]];
  function make(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let v = 0; for (let i = 1; i <= 4; i++) if (bytes.length + 2 <= VER[i][0]) { v = i; break; }
    if (!v) throw new Error('text too long');
    const [dc, ec, al] = VER[v], size = 17 + 4 * v;
    let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
    bits += '0000'.slice(0, Math.min(4, dc * 8 - bits.length)); while (bits.length % 8) bits += '0';
    const cw = bits.match(/.{8}/g).map((s) => parseInt(s, 2));
    for (let p = 0; cw.length < dc; p++) cw.push(p % 2 ? 0x11 : 0xec);
    // v4-M is 2 blocks in the standard; we only allow single-block versions (1-3) and v4 is excluded below
    if (v === 4) throw new Error('unsupported');
    const all = cw.concat(rs(cw, ec)), stream = all.map((b) => b.toString(2).padStart(8, '0')).join('') + '0'.repeat(v > 1 ? 7 : 0);
    const M = Array.from({ length: size }, () => new Array(size).fill(null)), F = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (r, c, val) => { M[r][c] = val; F[r][c] = true; };
    const finder = (r0, c0) => { for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) { const rr = r0 + r, cc = c0 + c; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; set(rr, cc, (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4)); } };
    finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
    for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    if (al) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(al + r, al + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    set(size - 8, 8, true);
    for (let i = 0; i < 9; i++) { if (!F[8][i]) set(8, i, false); if (!F[i][8]) set(i, 8, false); }
    for (let i = 0; i < 8; i++) { if (!F[8][size - 1 - i]) set(8, size - 1 - i, false); if (!F[size - 1 - i][8]) set(size - 1 - i, 8, false); }
    const masks = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
    const build = (mi) => {
      const G = M.map((row) => row.slice()); let k = 0, up = true;
      for (let c = size - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < size; i++) { const r = up ? size - 1 - i : i; for (let d = 0; d < 2; d++) { const cc = c - d; if (F[r][cc]) continue; let bit = stream[k++] === '1'; if (masks[mi](r, cc)) bit = !bit; G[r][cc] = bit; } } up = !up; }
      // format info (ECC M = 00)
      let fi = (0 << 3) | mi, rem = fi << 10; for (let i = 14; i >= 10; i--) if (rem >> i & 1) rem ^= 0x537 << (i - 10);
      const fmt = ((fi << 10) | rem) ^ 0x5412, bit = (i) => (fmt >> i & 1) === 1;
      for (let i = 0; i <= 5; i++) G[i][8] = bit(i); G[7][8] = bit(6); G[8][8] = bit(7); G[8][7] = bit(8); for (let i = 9; i < 15; i++) G[8][14 - i] = bit(i);
      for (let i = 0; i < 8; i++) G[8][size - 1 - i] = bit(i); for (let i = 8; i < 15; i++) G[size - 15 + i][8] = bit(i);
      return G;
    };
    const pen = (G) => { let p = 0; for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { if (c < size - 1 && r < size - 1 && G[r][c] === G[r][c + 1] && G[r][c] === G[r + 1][c] && G[r][c] === G[r + 1][c + 1]) p += 3; } for (let t = 0; t < 2; t++) for (let a = 0; a < size; a++) { let run = 1; for (let b = 1; b < size; b++) { const x = t ? G[b][a] : G[a][b], y = t ? G[b - 1][a] : G[a][b - 1]; if (x === y) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } } return p; };
    let best = null, bp = 1e9; for (let mi = 0; mi < 8; mi++) { const G = build(mi), p = pen(G); if (p < bp) { bp = p; best = G; } }
    return best;
  }
  function svg(text, px) {
    const G = make(text), n = G.length, q = 2; let d = '';
    G.forEach((row, r) => row.forEach((b, c) => { if (b) d += `M${c + q},${r + q}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" width="${px || 90}" height="${px || 90}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  g.BHQR = { make, svg }; if (typeof module !== 'undefined') module.exports = g.BHQR;
})(typeof window !== 'undefined' ? window : globalThis);
