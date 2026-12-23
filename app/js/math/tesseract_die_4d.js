/**
 * sandbox_experiment_v2/js/math/tesseract_die_4d.js
 * 
 * Mathematical Model and Physics Engine for 4D Tesseract Die (8-Cell Hypercube):
 * - 8 cubic cells numbered 1 through 8.
 * - Opposite cell pairs sum to 9:
 *     Cell 1 [-W] <-> Cell 8 [+W] (1 + 8 = 9)
 *     Cell 2 [-X] <-> Cell 7 [+X] (2 + 7 = 9)
 *     Cell 3 [+Z] <-> Cell 6 [-Z] (3 + 6 = 9)
 *     Cell 4 [+Y] <-> Cell 5 [-Y] (4 + 5 = 9)
 * - Salvador Dalí Cross (3D Unfolding Coordinates - Corpus Hypercubus):
 *     Cell 1: ( 0,  0,  0) [-W]
 *     Cell 2: (-1,  0,  0) [-X]
 *     Cell 3: ( 0,  0,  1) [+Z]
 *     Cell 4: ( 0,  1,  0) [+Y]
 *     Cell 5: ( 0, -1,  0) [-Y]
 *     Cell 6: ( 0,  0, -1) [-Z]
 *     Cell 7: ( 1,  0,  0) [+X]
 *     Cell 8: ( 0, -2,  0) [+W]
 * - 4D Rolling Physics in SO(4):
 *     90-degree rolling around contact edge in 3D (+X, -X, +Z, -Z) and 4D (+W, -W).
 *     Maintains exact orthogonal signed permutation matrix, contact cell, top cell,
 *     and adjacent cells, strictly preserving opposite-sum-9 at all times.
 */

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const exportsObj = factory();
    root.TesseractDie4D = exportsObj.TesseractDie4D;
    root.TESSERACT_DIE_CELLS = exportsObj.TESSERACT_DIE_CELLS;
    root.TESSERACT_DALI_COORDS = exportsObj.TESSERACT_DALI_COORDS;
    root.TESSERACT_ROLL_MATRICES = exportsObj.TESSERACT_ROLL_MATRICES;
    if (!root.World4DCore) root.World4DCore = {};
    Object.assign(root.World4DCore, exportsObj);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. CELL TOPOLOGY & CANONICAL DEFINITIONS
  // ---------------------------------------------------------------------------

  const TESSERACT_DIE_CELLS = {
    1: { id: 1, axis: '-W', normal: [ 0,  0,  0, -1], daliPos: { x:  0, y:  0, z:  0 }, color: '#38bdf8', label: '胞 1 (-W)' },
    2: { id: 2, axis: '-X', normal: [-1,  0,  0,  0], daliPos: { x: -1, y:  0, z:  0 }, color: '#60a5fa', label: '胞 2 (-X)' },
    3: { id: 3, axis: '+Z', normal: [ 0,  0,  1,  0], daliPos: { x:  0, y:  0, z:  1 }, color: '#34d399', label: '胞 3 (+Z)' },
    4: { id: 4, axis: '+Y', normal: [ 0,  1,  0,  0], daliPos: { x:  0, y:  1, z:  0 }, color: '#f472b6', label: '胞 4 (+Y)' },
    5: { id: 5, axis: '-Y', normal: [ 0, -1,  0,  0], daliPos: { x:  0, y: -1, z:  0 }, color: '#fbbf24', label: '胞 5 (-Y)' },
    6: { id: 6, axis: '-Z', normal: [ 0,  0, -1,  0], daliPos: { x:  0, y:  0, z: -1 }, color: '#a78bfa', label: '胞 6 (-Z)' },
    7: { id: 7, axis: '+X', normal: [ 1,  0,  0,  0], daliPos: { x:  1, y:  0, z:  0 }, color: '#f87171', label: '胞 7 (+X)' },
    8: { id: 8, axis: '+W', normal: [ 0,  0,  0,  1], daliPos: { x:  0, y: -2, z:  0 }, color: '#2dd4bf', label: '胞 8 (+W)' }
  };

  const TESSERACT_DALI_COORDS = {
    1: { x:  0, y:  0, z:  0 },
    2: { x: -1, y:  0, z:  0 },
    3: { x:  0, y:  0, z:  1 },
    4: { x:  0, y:  1, z:  0 },
    5: { x:  0, y: -1, z:  0 },
    6: { x:  0, y:  0, z: -1 },
    7: { x:  1, y:  0, z:  0 },
    8: { x:  0, y: -2, z:  0 }
  };

  const DIRS_4D = {
    '+X': [ 1,  0,  0,  0],
    '-X': [-1,  0,  0,  0],
    '+Y': [ 0,  1,  0,  0],
    '-Y': [ 0, -1,  0,  0],
    '+Z': [ 0,  0,  1,  0],
    '-Z': [ 0,  0, -1,  0],
    '+W': [ 0,  0,  0,  1],
    '-W': [ 0,  0,  0, -1]
  };

  // ---------------------------------------------------------------------------
  // 2. SO(4) 90-DEGREE ROLLING MATRICES
  // ---------------------------------------------------------------------------
  // Rolling towards direction D pivots around contact edge so that
  // the cell facing D becomes the new ground contact (-Y).
  // Det = +1 for all matrices (proper SO(4) rotations).
  const TESSERACT_ROLL_MATRICES = {
    '+X': [
      [ 0,  1,  0,  0],
      [-1,  0,  0,  0],
      [ 0,  0,  1,  0],
      [ 0,  0,  0,  1]
    ],
    '-X': [
      [ 0, -1,  0,  0],
      [ 1,  0,  0,  0],
      [ 0,  0,  1,  0],
      [ 0,  0,  0,  1]
    ],
    '+Y': [
      [ 1,  0,  0,  0],
      [ 0,  0,  1,  0],
      [ 0, -1,  0,  0],
      [ 0,  0,  0,  1]
    ],
    '-Y': [
      [ 1,  0,  0,  0],
      [ 0,  0, -1,  0],
      [ 0,  1,  0,  0],
      [ 0,  0,  0,  1]
    ],
    '+Z': [
      [ 1,  0,  0,  0],
      [ 0,  0, -1,  0],
      [ 0,  1,  0,  0],
      [ 0,  0,  0,  1]
    ],
    '-Z': [
      [ 1,  0,  0,  0],
      [ 0,  0,  1,  0],
      [ 0, -1,  0,  0],
      [ 0,  0,  0,  1]
    ],
    '+W': [
      [ 1,  0,  0,  0],
      [ 0,  0,  0, -1],
      [ 0,  0,  1,  0],
      [ 0,  1,  0,  0]
    ],
    '-W': [
      [ 1,  0,  0,  0],
      [ 0,  0,  0,  1],
      [ 0,  0,  1,  0],
      [ 0, -1,  0,  0]
    ]
  };

  // ---------------------------------------------------------------------------
  // 3. MATRIX MATH HELPERS
  // ---------------------------------------------------------------------------

  function multiplyMat4(A, B) {
    const out = [];
    for (let r = 0; r < 4; r++) {
      out[r] = [];
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          sum += A[r][k] * B[k][c];
        }
        out[r][c] = sum;
      }
    }
    return out;
  }

  function transformVec4(M, v) {
    const out = [];
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        sum += M[r][c] * v[c];
      }
      out[r] = sum;
    }
    return out;
  }

  function cloneMatrix4(m) {
    return [
      [...m[0]],
      [...m[1]],
      [...m[2]],
      [...m[3]]
    ];
  }

  function createIdentity4() {
    return [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1]
    ];
  }

  // ---------------------------------------------------------------------------
  // 4. TESSERACT DIE CLASS
  // ---------------------------------------------------------------------------

  class TesseractDie4D {
    constructor(options = {}) {
      this.matrix = options.matrix ? cloneMatrix4(options.matrix) : createIdentity4();
      this.position = options.position ? { ...options.position } : { x: 0, y: 0, z: 0, w: 0 };
      this.moveHistory = Array.isArray(options.moveHistory) ? [...options.moveHistory] : [];
      this.stateHistory = [];
    }

    // Static accessors
    static getOppositeCell(cell) {
      const c = Number(cell);
      if (c >= 1 && c <= 8) return 9 - c;
      return null;
    }

    static areOpposite(c1, c2) {
      return (Number(c1) + Number(c2) === 9);
    }

    static getCellData(cell) {
      return TESSERACT_DIE_CELLS[cell] ? { ...TESSERACT_DIE_CELLS[cell] } : null;
    }

    static getAllCells() {
      return Object.values(TESSERACT_DIE_CELLS);
    }

    static getDaliCoordinates() {
      return { ...TESSERACT_DALI_COORDS };
    }

    static getAdjacentCells(cell) {
      const c = Number(cell);
      const opp = 9 - c;
      const res = [];
      for (let i = 1; i <= 8; i++) {
        if (i !== c && i !== opp) res.push(i);
      }
      return res;
    }

    // Instance methods
    getOrientationMatrix() {
      return cloneMatrix4(this.matrix);
    }

    getCellWorldNormal(cellId) {
      const cell = TESSERACT_DIE_CELLS[cellId];
      if (!cell) return [0, 0, 0, 0];
      return transformVec4(this.matrix, cell.normal);
    }

    getCellAtDirection(dirName) {
      const target = DIRS_4D[dirName];
      if (!target) return null;
      for (let id = 1; id <= 8; id++) {
        const n = this.getCellWorldNormal(id);
        if (n[0] === target[0] && n[1] === target[1] && n[2] === target[2] && n[3] === target[3]) {
          return id;
        }
      }
      return null;
    }

    getTopCell() {
      return this.getCellAtDirection('+Y');
    }

    getContactCell() {
      return this.getCellAtDirection('-Y');
    }

    getDirectionOfCell(cellId) {
      const n = this.getCellWorldNormal(cellId);
      for (const [dir, vec] of Object.entries(DIRS_4D)) {
        if (n[0] === vec[0] && n[1] === vec[1] && n[2] === vec[2] && n[3] === vec[3]) {
          return dir;
        }
      }
      return null;
    }

    getAllCellDirections() {
      const res = {};
      for (let id = 1; id <= 8; id++) {
        res[id] = this.getDirectionOfCell(id);
      }
      return res;
    }

    roll(direction) {
      if (!TESSERACT_ROLL_MATRICES[direction]) {
        throw new Error(`Invalid 4D roll direction: ${direction}. Must be one of +X, -X, +Y, -Y, +Z, -Z, +W, -W.`);
      }

      // Record undo state
      this.stateHistory.push({
        matrix: cloneMatrix4(this.matrix),
        position: { ...this.position },
        move: direction
      });

      // Apply SO(4) rotation
      this.matrix = multiplyMat4(TESSERACT_ROLL_MATRICES[direction], this.matrix);

      // Update grid position
      switch (direction) {
        case '+X': this.position.x += 1; break;
        case '-X': this.position.x -= 1; break;
        case '+Y': this.position.y += 1; break;
        case '-Y': this.position.y -= 1; break;
        case '+Z': this.position.z += 1; break;
        case '-Z': this.position.z -= 1; break;
        case '+W': this.position.w += 1; break;
        case '-W': this.position.w -= 1; break;
      }

      this.moveHistory.push(direction);

      return {
        topCell: this.getTopCell(),
        contactCell: this.getContactCell(),
        position: { ...this.position },
        move: direction
      };
    }

    undo() {
      if (this.stateHistory.length === 0) return false;
      const prev = this.stateHistory.pop();
      this.matrix = prev.matrix;
      this.position = prev.position;
      this.moveHistory.pop();
      return true;
    }

    reset() {
      this.matrix = createIdentity4();
      this.position = { x: 0, y: 0, z: 0, w: 0 };
      this.moveHistory = [];
      this.stateHistory = [];
    }

    clone() {
      return new TesseractDie4D({
        matrix: this.matrix,
        position: this.position,
        moveHistory: this.moveHistory
      });
    }

    matchesOrientation(otherDie) {
      if (!otherDie || !(otherDie instanceof TesseractDie4D)) return false;
      for (let id = 1; id <= 8; id++) {
        const nA = this.getCellWorldNormal(id);
        const nB = otherDie.getCellWorldNormal(id);
        if (nA[0] !== nB[0] || nA[1] !== nB[1] || nA[2] !== nB[2] || nA[3] !== nB[3]) {
          return false;
        }
      }
      return true;
    }

    matchesTopCell(targetCell) {
      return this.getTopCell() === Number(targetCell);
    }
  }

  return {
    TesseractDie4D,
    TESSERACT_DIE_CELLS,
    TESSERACT_DALI_COORDS,
    TESSERACT_ROLL_MATRICES
  };
});
