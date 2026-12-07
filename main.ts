// Rubik's Cube solver — entry for make.fun bounty "Build the best Rubik's Cube
// solver, 6 December 2026" (rubiks-cube-solver-01-run-20261206).
//
// Method: Herbert Kociemba's two-phase algorithm, implemented from scratch in
// this file (cube model, coordinates, move tables, pruning tables, IDA* search),
// searched from six starting points: the cube on three axes (UD, FB, RL) and
// the inverse cube on the same three axes ("two-sided"); the shortest solution
// of the six is kept, because two-phase solution length depends on the axis
// and on solving the cube vs. its inverse. Phase-1 pruning combines three
// tables: (slice, twist), (slice, flip), and (flip, twist). Search budget is a
// fixed node count per variant (8,000,000), so the program is deterministic:
// two runs write byte-identical outputs, and it never reads the wall clock.
// License: MIT (see LICENSE).
//
// My own implementation of Kociemba's two-phase algorithm for the 3x3x3 cube.
// Written from scratch for the make.fun Rubik's Cube solver bounty.
// No code is copied from the kit's baseline; the algorithm itself (coordinates,
// move tables, pruning tables, two-phase IDA* search) is the standard public
// Kociemba two-phase method. Deterministic: the search counts nodes, never time.
//
// Cube model: cubie representation. Corners 0..7 = URF UFL ULB UBR DFR DLF DBL DRB.
// Edges 0..11 = UR UF UL UB DR DF DL DB FR FL BL BR.
// Facelet string: Kociemba order, faces U R F D L B, 9 facelets each, row-major.

const FACES = 'URFDLB';

// Facelet indices of each cubie position (corner: 3 facelets, edge: 2).
// f(face, n) = 9 * faceIndex + n - 1.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six quarter-turn face moves as cubie permutations + orientation deltas.
// cp[i] = which cubie moves to position i; co[i] = orientation added at position i.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

class Cube {
  constructor() {
    this.cp = [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() {
    const c = new Cube();
    c.cp = this.cp.slice(); c.co = this.co.slice();
    c.ep = this.ep.slice(); c.eo = this.eo.slice();
    return c;
  }
  // Apply one quarter turn of the given face (0..5).
  turnFace(f) {
    const m = BASIC[f];
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let i = 0; i < 8; i++) { cp[i] = this.cp[m.cp[i]]; co[i] = (this.co[m.cp[i]] + m.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { ep[i] = this.ep[m.ep[i]]; eo[i] = (this.eo[m.ep[i]] + m.eo[i]) % 2; }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }
  // Move number m = face*3 + power (0 quarter, 1 half, 2 counter-quarter).
  turn(m) {
    const f = (m / 3) | 0, p = m % 3;
    for (let k = 0; k <= p; k++) this.turnFace(f);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++)
      out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++)
      out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j); c.cp[i] = j; c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j); c.ep[i] = j; c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------------------------------------------------------------- coordinates
// A coordinate packs part of the cube state into one integer.
// - twist: corner orientations, 3^7 = 2187 (last corner implied by the sum).
// - flip: edge orientations, 2^11 = 2048.
// - Permutation coordinates (URFtoDLF etc.): a combination part (which positions
//   the tracked cubies occupy) times a factorial part (their order, Lehmer code).

const Cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const factorial = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };

function permCoord(isCorner, start, end, fromEnd) {
  const maxOur = end - start;                 // tracked cubies are start..end
  const maxB = factorial(maxOur + 1);         // size of the Lehmer part
  const maxAll = isCorner ? 7 : 11;           // last position index
  const name = isCorner ? 'cp' : 'ep';
  return {
    get(cube) {
      const perm = cube[name];
      const our = new Array(maxOur + 1).fill(-1);
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          const t = our[0];
          for (let i = 0; i < j; i++) our[i] = our[i + 1];
          our[j] = t;
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
    set(cube, index) {
      const our = [];
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          const t = our[j];
          for (let i = j; i > 0; i--) our[i] = our[i - 1];
          our[0] = t;
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) { perm[j] = our[maxOur - x]; a -= c; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; }
        }
      }
      return cube;
    },
  };
}

const COORD = {
  twist: {
    get(cube) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
    set(cube, v) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) { const o = v % 3; v = (v / 3) | 0; cube.co[i] = o; parity += o; }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
  },
  flip: {
    get(cube) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
    set(cube, v) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) { const o = v % 2; v = (v / 2) | 0; cube.eo[i] = o; parity += o; }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
  },
  URFtoDLF: permCoord(true, 0, 5),
  URtoUL: permCoord(false, 0, 2),
  UBtoDF: permCoord(false, 3, 5),
  URtoDF: permCoord(false, 0, 5),
  FRtoBR: permCoord(false, 8, 11, true),
};

// ---------------------------------------------------------------- tables
const N_TWIST = 2187, N_FLIP = 2048, N_FRtoBR = 11880;
const N_SLICE1 = 495, N_SLICE2 = 24;
const N_URFtoDLF = 20160, N_URtoDF = 20160, N_URtoUL = 1320, N_UBtoDF = 1320;

// Parity of the corner permutation flips on odd quarter turns of U/D/F/B and
// stays on R/L; encoded per move (index = move number 0..17).
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
// Phase 2 may only use U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move of face `last` (face 6 = start): never the same face
// twice running; opposite faces only in the order U D, R L, F B.
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++)
    if (last === 6 || (face !== last && face !== last - 3))
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const T = {};

function buildMoveTable(isCorner, coordName, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    COORD[coordName].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        if (isCorner) { const m = BASIC[j]; const cp = new Array(8), co = new Array(8); for (let t = 0; t < 8; t++) { cp[t] = cube.cp[m.cp[t]]; co[t] = (cube.co[m.cp[t]] + m.co[t]) % 3; } cube.cp = cp; cube.co = co; }
        else { const m = BASIC[j]; const ep = new Array(12), eo = new Array(12); for (let t = 0; t < 12; t++) { ep[t] = cube.ep[m.ep[t]]; eo[t] = (cube.eo[m.ep[t]] + m.eo[t]) % 2; } cube.ep = ep; cube.eo = eo; }
        table[i * 18 + j * 3 + k] = COORD[coordName].get(cube);
      }
      // one more quarter turn restores the face (4 x quarter = identity)
      if (isCorner) { const m = BASIC[j]; const cp = new Array(8), co = new Array(8); for (let t = 0; t < 8; t++) { cp[t] = cube.cp[m.cp[t]]; co[t] = (cube.co[m.cp[t]] + m.co[t]) % 3; } cube.cp = cp; cube.co = co; }
      else { const m = BASIC[j]; const ep = new Array(12), eo = new Array(12); for (let t = 0; t < 12; t++) { ep[t] = cube.ep[m.ep[t]]; eo[t] = (cube.eo[m.ep[t]] + m.eo[t]) % 2; } cube.ep = ep; cube.eo = eo; }
    }
  }
  return table;
}

// Breadth-first distances from 0 over the given moves (queue-based).
function buildPruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = table[cur] + 1;
    for (const m of moves) {
      const nxt = next(cur, m);
      if (table[nxt] === 255) { table[nxt] = d; queue[tail++] = nxt; }
    }
  }
  return table;
}

function initTables() {
  if (T.ready) return;
  T.twist = buildMoveTable(true, 'twist', N_TWIST);
  T.flip = buildMoveTable(false, 'flip', N_FLIP);
  T.FRtoBR = buildMoveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = buildMoveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = buildMoveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = buildMoveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = buildMoveTable(false, 'UBtoDF', N_UBtoDF);
  // Merge the two 3-edge coordinates into the 6-edge one (or -1 on conflict).
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let bad = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { bad = true; break; }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = bad ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  // Combined phase-1 pruning: (slice, twist) and (slice, flip).
  T.sliceTwist = buildPruningTable(N_SLICE1 * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE1, twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = buildPruningTable(N_SLICE1 * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE1, flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  // Combined phase-2 pruning: (slice, corner perm, parity) and (slice, edge perm, parity).
  T.sliceURFtoDLFParity = buildPruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = buildPruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.flipTwist = buildPruningTable(N_FLIP * N_TWIST, all18, (i, m) => {
    const twist = i % N_TWIST, flip = (i / N_TWIST) | 0;
    return T.flip[flip * 18 + m] * N_TWIST + T.twist[twist * 18 + m];
  });
  T.sliceMove = new Uint16Array(N_SLICE1 * 18);
  for (let i = 0; i < N_SLICE1; i++) for (let m = 0; m < 18; m++)
    T.sliceMove[i * 18 + m] = (T.FRtoBR[i * 24 * 18 + m] / 24) | 0;
  T.ready = true;
}

// ---------------------------------------------------------------- search
const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

/**
 * Shortest solution of `cube` found within `nodes` search nodes and `maxLength`
 * moves: phase 1 by iterative deepening into the subgroup <U, D, R2, F2, L2, B2>,
 * then phase 2 inside the moves left. Returns { moves, nodes }; moves is null
 * when nothing fits maxLength within the budget.
 */
function solve(cube, { maxLength = 22, nodes = Infinity } = {}) {
  initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const flipT = T.flip, twistT = T.twist, sliceMove = T.sliceMove;
  const sliceFlip = T.sliceFlip, sliceTwist = T.sliceTwist, flipTwist = T.flipTwist;
  const urtodfT = T.URtoDF, urftodlfT = T.URFtoDLF, frtobrT = T.FRtoBR;
  const prunA = T.sliceURtoDFParity, prunB = T.sliceURFtoDLFParity;
  const dist1 = (flip, twist, slice) => {
    let d = sliceFlip[N_SLICE1 * flip + slice];
    const d2 = sliceTwist[N_SLICE1 * twist + slice]; if (d2 > d) d = d2;
    const d3 = flipTwist[flip * N_TWIST + twist]; if (d3 > d) d = d3;
    return d;
  };
  const dist2 = (urtodf, urftodlf, frtobr, parity) => {
    const d = prunA[(N_SLICE2 * urtodf + frtobr) * 2 + parity];
    const d2 = prunB[(N_SLICE2 * urftodlf + frtobr) * 2 + parity];
    return d2 > d ? d2 : d;
  };

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, urtodfT[urtodf * 18 + m], urftodlfT[urftodlf * 18 + m], frtobrT[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0, frtobr = frtobr0, parity = parity0;
    let urtoul = urtoul0, ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, flipT[flip * 18 + m], twistT[twist * 18 + m], sliceMove[slice * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}


// ---------------------------------------------------------------- rotations
// Whole-cube rotations (see RINGKASAN.md for the derivation).
const ROT_CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const ROT_EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_FACES = [[0,1,2],[0,2,4],[0,4,5],[0,5,1],[3,2,1],[3,4,2],[3,5,4],[3,1,5]];
const EDGE_FACES = [[0,1],[0,2],[0,4],[0,5],[3,1],[3,2],[3,4],[3,5],[2,1],[2,4],[5,4],[5,1]];

function buildPerm(faceMap) {
  // position maps by matching face sets
  const rawKey = (faces) => [...faces].sort((a, b) => a - b).join(',');
  const mappedKey = (faces) => faces.map(f => faceMap[f]).sort((a, b) => a - b).join(',');
  const cMap = CORNER_FACES.map(fs => CORNER_FACES.findIndex(gs => rawKey(gs) === mappedKey(fs)));
  const eMap = EDGE_FACES.map(fs => EDGE_FACES.findIndex(gs => rawKey(gs) === mappedKey(fs)));
  const perm = new Array(54); // perm[newIdx] = oldIdx
  for (let i = 0; i < 8; i++) {
    const j = cMap[i];
    for (let k = 0; k < 3; k++) {
      const oldIdx = ROT_CORNER_FACELET[i][k];
      const oldFace = (oldIdx / 9) | 0;
      const newFace = faceMap[oldFace];
      const k2 = ROT_CORNER_FACELET[j].findIndex(idx => ((idx / 9) | 0) === newFace);
      perm[ROT_CORNER_FACELET[j][k2]] = oldIdx;
    }
  }
  for (let i = 0; i < 12; i++) {
    const j = eMap[i];
    for (let k = 0; k < 2; k++) {
      const oldIdx = ROT_EDGE_FACELET[i][k];
      const oldFace = (oldIdx / 9) | 0;
      const newFace = faceMap[oldFace];
      const k2 = ROT_EDGE_FACELET[j].findIndex(idx => ((idx / 9) | 0) === newFace);
      perm[ROT_EDGE_FACELET[j][k2]] = oldIdx;
    }
  }
  // centres
  for (let f = 0; f < 6; f++) perm[faceMap[f] * 9 + 4] = f * 9 + 4;
  return perm;
}

function makeRotation(faceMap) {
  const perm = buildPerm(faceMap);
  const invFaceMap = new Array(6);
  for (let f = 0; f < 6; f++) invFaceMap[faceMap[f]] = f;
  return {
    // rotate positions, then relabel colours by faceMap so centres match the standard orientation
    rotateFacelets: (s) => { const out = new Array(54); for (let i = 0; i < 54; i++) out[i] = 'URFDLB'[faceMap['URFDLB'.indexOf(s[perm[i]])]]; return out.join(''); },
    mapMoveBack: (face, power) => [invFaceMap[face], power],
    faceMap,
  };
}
// ROT_R: U->F, R->R, F->D, D->B, L->L, B->U (axis = FB). ROT_F: U->R, R->D, F->F, D->L, L->U, B->B (axis = RL).
const ROTATIONS = [null, makeRotation([2,1,3,5,4,0]), makeRotation([1,3,2,4,0,5])];

// ---------------------------------------------------------------- inverse
// The inverse cube: solving it and inverting the solution (reverse order,
// each move inverted) solves the original cube. In cubie terms the cubie at
// position i moves to position cp[i] (resp. ep[i]) with negated orientation.
function inverseCube(cube) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) { inv.cp[cube.cp[i]] = i; inv.co[cube.cp[i]] = (3 - cube.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[cube.ep[i]] = i; inv.eo[cube.ep[i]] = cube.eo[i]; }
  return inv;
}
const invertMoves = (moves) => moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (2 - (m % 3)));

// ---------------------------------------------------------------- driver
// Reads every instance under the input dir, solves it from six starting points
// (three axes x cube/inverse) with a fixed node budget each, keeps the
// shortest solution, and writes /output/<id>/solution.txt. Each later variant
// only needs to beat the best length so far, so its maxLength shrinks.
// Deterministic: the search counts nodes, never the clock; no randomness, no
// environment input beyond the documented dirs.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const NODES_PER_VARIANT = 8000000;

initTables();
for (const id of readdirSync(INPUT_DIR).sort()) {
  const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(id + '/cube.txt names no cube');
  let best = null;
  for (let axis = 0; axis < 3; axis++) {
    for (let inverse = 0; inverse < 2; inverse++) {
      const oriented = axis === 0 ? facelets : ROTATIONS[axis].rotateFacelets(facelets);
      let start = Cube.fromFacelets(oriented);
      if (inverse) start = inverseCube(start);
      const { moves } = solve(start, { maxLength: best === null ? 22 : best.length - 1, nodes: NODES_PER_VARIANT });
      if (!moves) continue;
      let back = inverse ? invertMoves(moves) : moves;
      if (axis !== 0)
        back = back.map((m) => ROTATIONS[axis].mapMoveBack((m / 3) | 0, m % 3)).map(([f, p]) => f * 3 + p);
      if (!Cube.fromFacelets(facelets).apply(back).isSolved()) continue;
      if (best === null || back.length < best.length) best = back;
    }
  }
  if (best === null) throw new Error(id + ': no solution found');
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
