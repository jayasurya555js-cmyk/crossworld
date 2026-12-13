"use strict";

/* ==========================================
   CROSSWORD CHALLENGE — SHARED ENGINE
   Loaded by every page (index/daily/create/shared.html).
   Page-specific logic lives in each page's own <script> instead.
========================================== */

/* ------------------------------------------
   CONSTANTS & DOM HELPER
------------------------------------------ */

const DEFAULT_SIZE = 5;   // size of old shared links and the DAILY_PUZZLE demo above

// "Create your own puzzle" always builds an 8x8 grid, so words can be
// up to 8 letters long and five words fit far more easily.
const CREATOR_SIZE = 8;
const MAX_CREATOR_WORDS = 8;
const SITE_LOGO_SRC = new URL("assets/crossworld-logo.png", document.currentScript.src).href;

function $(id) {
  return document.getElementById(id);
}

/* ------------------------------------------
   DEMO / FALLBACK PUZZLE
   Used for the Home page preview, and as a last-resort fallback
   if the Daily page somehow ends up with no usable puzzles.
------------------------------------------ */

const DAILY_PUZZLE = {
  title: "Today's Crossword",
  size: 5,

  words: [
    { word: "APPLE", clue: "A fruit that can be red or green", row: 0, col: 0, direction: "across" },
    { word: "PLANT", clue: "A living thing that grows in soil", row: 0, col: 0, direction: "down" },
    { word: "LEMON", clue: "A yellow citrus fruit", row: 0, col: 4, direction: "down" },
    { word: "PEN", clue: "Something you write with", row: 2, col: 0, direction: "across" },
    { word: "EAT", clue: "What you do when you have food", row: 4, col: 0, direction: "across" }
  ]
};

/* ------------------------------------------
   TEXT HELPERS
------------------------------------------ */

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return String(minutes).padStart(2, "0") + ":" +
    String(secs).padStart(2, "0");
}

function setStatus(elementId, message, type = "success") {
  const element = $(elementId);

  if (!message) {
    element.className = "status-message";
    element.textContent = "";
    return;
  }

  element.className = "status-message show " + type;
  element.textContent = message;
}

function cleanWord(word) {
  return word.toUpperCase().replace(/[^A-Z]/g, "");
}

/* ------------------------------------------
   SHAREABLE LINK ENCODING
------------------------------------------ */

function encodePuzzle(puzzle) {
  // Compact wire format: each word is a short array instead of an
  // object with full key names, and the title/size are only
  // included when they aren't the default — this keeps shared links
  // noticeably shorter than a full JSON dump of the puzzle.
  const compact = {
    w: puzzle.words.map(item => [
      item.word,
      item.clue,
      item.row,
      item.col,
      item.direction === "down" ? "d" : "a"
    ])
  };

  if (puzzle.title && puzzle.title !== "Custom Crossword") {
    compact.t = puzzle.title;
  }

  // Older links never stored a size (they were always 5x5), so the
  // size is only written when it differs from that default.
  if (puzzle.size && puzzle.size !== DEFAULT_SIZE) {
    compact.s = puzzle.size;
  }

  return base64UrlEncode(JSON.stringify(compact));
}

function decodePuzzle(encoded) {
  try {
    const data = JSON.parse(base64UrlDecode(encoded));

    // Compact format: { w: [[word, clue, row, col, dir], ...], t?: title }
    if (data && Array.isArray(data.w)) {
      return {
        title: data.t || "Custom Crossword",
        size: Number.isInteger(data.s) ? data.s : DEFAULT_SIZE,
        words: data.w.map(([word, clue, row, col, dir]) => ({
          word,
          clue,
          row,
          col,
          direction: dir === "d" ? "down" : "across"
        }))
      };
    }

    // Legacy format from earlier links: a full, uncompressed puzzle
    // object. Still supported so old shared links keep working.
    if (data && Array.isArray(data.words)) {
      return data;
    }

    return null;
  } catch (error) {
    return null;
  }
}

function base64UrlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";

  bytes.forEach(byte => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(encoded) {
  const base64 = encoded
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = base64 + "=".repeat(
    (4 - base64.length % 4) % 4
  );

  const binary = atob(padded);
  const bytes = Uint8Array.from(
    binary,
    char => char.charCodeAt(0)
  );

  return new TextDecoder().decode(bytes);
}

/* ------------------------------------------
   BUILD GRID
------------------------------------------ */

function createEmptyGrid(size = DEFAULT_SIZE) {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({
      letter: "",
      number: null,
      black: true,
      across: null,
      down: null
    }))
  );
}

function buildGrid(puzzle) {
  const grid = createEmptyGrid(puzzle.size || DEFAULT_SIZE);

  puzzle.words.forEach((word, index) => {
    const text = cleanWord(word.word);
    const direction = word.direction;
    const row = word.row;
    const col = word.col;

    for (let i = 0; i < text.length; i++) {
      const r = row + (direction === "down" ? i : 0);
      const c = col + (direction === "across" ? i : 0);

      if (
        r < 0 ||
        c < 0 ||
        r >= grid.length ||
        c >= grid.length
      ) continue;

      const cell = grid[r][c];

      cell.black = false;
      cell.letter = text[i];

      if (direction === "across") {
        cell.across = index;
      } else {
        cell.down = index;
      }
    }
  });

  let clueNumber = 1;

  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid.length; c++) {
      const cell = grid[r][c];

      if (cell.black) continue;

      const leftCell = c > 0 ? grid[r][c - 1] : null;
      const upCell = r > 0 ? grid[r - 1][c] : null;

      // A cell starts an across word if there's no cell to its left,
      // that cell is black, OR that cell simply isn't part of the
      // same across word — not just "isn't black". Two across words
      // can sit right next to each other with no black divider
      // between them (e.g. the left cell only belongs to a down
      // word), and that still counts as a new start.
      const startsAcross =
        cell.across !== null &&
        (!leftCell || leftCell.black || leftCell.across !== cell.across);

      const startsDown =
        cell.down !== null &&
        (!upCell || upCell.black || upCell.down !== cell.down);

      if (startsAcross || startsDown) {
        cell.number = clueNumber++;
      }
    }
  }

  return grid;
}

/* ------------------------------------------
   CROSSWORD GENERATOR
   Backtracking placement algorithm. generateCrossword(words, size)
   works for any grid size; the Creator uses 8x8, Daily uses 5-8.
   options.preferSpan asks for a layout that touches all four edges
   (used for the Daily puzzles so a 7x7 really looks like a 7x7).
------------------------------------------ */

function generateCrossword(words, size = DEFAULT_SIZE, options = {}) {

  const preferSpan = options.preferSpan === true;
  const nodeBudget = options.maxNodes || 60000;

  const items = words
    .map(item => ({
      word: cleanWord(item.word),
      clue: String(item.clue || "").trim()
    }))
    .sort((a, b) => b.word.length - a.word.length);

  if (items.length === 0) return null;

  if (items.some(item =>
    item.word.length < 2 ||
    item.word.length > size
  )) {
    return null;
  }

  const grid = Array.from({ length: size }, () => Array(size).fill(null));

  const dirGrid = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({ across: false, down: false }))
  );

  const placements = [];
  const usedItems = new Set();

  function canPlace(word, row, col, direction) {

    const beforeR = row - (direction === "down" ? 1 : 0);
    const beforeC = col - (direction === "across" ? 1 : 0);

    if (
      beforeR >= 0 && beforeC >= 0 &&
      grid[beforeR][beforeC] !== null
    ) {
      return false;
    }

    const afterR = row + (direction === "down" ? word.length : 0);
    const afterC = col + (direction === "across" ? word.length : 0);

    if (
      afterR < size && afterC < size &&
      grid[afterR][afterC] !== null
    ) {
      return false;
    }

    for (let i = 0; i < word.length; i++) {

      const r = row + (direction === "down" ? i : 0);
      const c = col + (direction === "across" ? i : 0);

      if (r < 0 || c < 0 || r >= size || c >= size) {
        return false;
      }

      const existing = grid[r][c];

      if (existing !== null) {

        if (existing !== word[i]) return false;
        if (dirGrid[r][c][direction]) return false;

      } else {

        if (direction === "across") {
          if (
            (r > 0 && grid[r - 1][c] !== null) ||
            (r < size - 1 && grid[r + 1][c] !== null)
          ) {
            return false;
          }
        } else {
          if (
            (c > 0 && grid[r][c - 1] !== null) ||
            (c < size - 1 && grid[r][c + 1] !== null)
          ) {
            return false;
          }
        }
      }
    }

    return true;
  }

  function place(itemIndex, row, col, direction) {

    const word = items[itemIndex].word;
    const letterChanges = [];
    const dirChanges = [];

    for (let i = 0; i < word.length; i++) {

      const r = row + (direction === "down" ? i : 0);
      const c = col + (direction === "across" ? i : 0);

      if (grid[r][c] === null) {
        grid[r][c] = word[i];
        letterChanges.push([r, c]);
      }

      if (!dirGrid[r][c][direction]) {
        dirGrid[r][c][direction] = true;
        dirChanges.push([r, c]);
      }
    }

    placements.push({ itemIndex, row, col, direction });
    usedItems.add(itemIndex);

    return { letterChanges, dirChanges, direction, itemIndex };
  }

  function undo(changed) {

    changed.letterChanges.forEach(([r, c]) => {
      grid[r][c] = null;
    });

    changed.dirChanges.forEach(([r, c]) => {
      dirGrid[r][c][changed.direction] = false;
    });

    placements.pop();
    usedItems.delete(changed.itemIndex);
  }

  // Returns every legal spot for a word. `crosses` counts how many
  // existing letters the word would share.
  function findCandidates(itemIndex, requireCrossing) {

    const word = items[itemIndex].word;
    const candidates = [];

    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {

        for (const direction of ["across", "down"]) {

          if (!canPlace(word, row, col, direction)) continue;

          let crosses = 0;

          for (let i = 0; i < word.length; i++) {
            const r = row + (direction === "down" ? i : 0);
            const c = col + (direction === "across" ? i : 0);
            if (grid[r][c] === word[i]) crosses++;
          }

          if (!requireCrossing || crosses > 0) {
            candidates.push({ itemIndex, row, col, direction, crosses });
          }
        }
      }
    }

    return candidates;
  }

  function coversWholeGrid() {

    let minR = size, maxR = -1, minC = size, maxC = -1;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === null) continue;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }

    return minR === 0 && minC === 0 &&
      maxR === size - 1 && maxC === size - 1;
  }

  function attempt(requireSpan) {

    let nodes = 0;
    let gaveUp = false;
    const visited = new Set();

    function stateKey() {
      return placements
        .map(p => `${p.itemIndex}:${p.row},${p.col},${p.direction[0]}`)
        .sort()
        .join("|");
    }

    function solve() {

      if (placements.length === items.length) {
        return !requireSpan || coversWholeGrid();
      }

      if (gaveUp) return false;

      if (++nodes > nodeBudget) {
        gaveUp = true;
        return false;
      }

      const key = stateKey();
      if (visited.has(key)) return false;
      visited.add(key);

      let candidates = [];

      if (placements.length === 0) {
        // Start with the longest word; every other word then has to
        // cross something that is already on the board.
        candidates = findCandidates(0, false);

        const center = (size - 1) / 2;

        candidates.sort((a, b) => {
          const da = Math.abs(a.row - center) + Math.abs(a.col - center);
          const db = Math.abs(b.row - center) + Math.abs(b.col - center);
          return da - db;
        });

      } else {

        for (let i = 0; i < items.length; i++) {
          if (usedItems.has(i)) continue;
          candidates.push(...findCandidates(i, true));
        }

        // Prefer spots that touch more letters, then longer words.
        candidates.sort((a, b) =>
          b.crosses - a.crosses ||
          items[b.itemIndex].word.length - items[a.itemIndex].word.length
        );
      }

      for (const candidate of candidates) {

        const changed = place(
          candidate.itemIndex,
          candidate.row,
          candidate.col,
          candidate.direction
        );

        if (solve()) return true;

        undo(changed);

        if (gaveUp) return false;
      }

      return false;
    }

    return solve();
  }

  let solved = false;

  if (preferSpan) solved = attempt(true);

  if (!solved) {
    // Reset the board (a failed attempt always undoes itself, but be safe).
    placements.length = 0;
    usedItems.clear();
    solved = attempt(false);
  }

  if (!solved) return null;

  // Centre the finished layout inside the grid so a small puzzle
  // doesn't sit in one corner.
  let minR = size, maxR = -1, minC = size, maxC = -1;

  placements.forEach(p => {
    const len = items[p.itemIndex].word.length;
    const endR = p.row + (p.direction === "down" ? len - 1 : 0);
    const endC = p.col + (p.direction === "across" ? len - 1 : 0);
    minR = Math.min(minR, p.row);
    minC = Math.min(minC, p.col);
    maxR = Math.max(maxR, endR);
    maxC = Math.max(maxC, endC);
  });

  const shiftR = Math.floor((size - (maxR - minR + 1)) / 2) - minR;
  const shiftC = Math.floor((size - (maxC - minC + 1)) / 2) - minC;

  const result = placements
    .map(p => ({
      word: items[p.itemIndex].word,
      clue: items[p.itemIndex].clue,
      row: p.row + shiftR,
      col: p.col + shiftC,
      direction: p.direction
    }))
    // Reading order keeps the Across/Down clue lists in number order.
    .sort((a, b) =>
      a.row - b.row ||
      a.col - b.col ||
      (a.direction === b.direction ? 0 : a.direction === "across" ? -1 : 1)
    );

  return {
    title: "Custom Crossword",
    size,
    words: result
  };
}

/* ------------------------------------------
   BOMBS IN BLOCKED CELLS
   Every blocked (black) cell holds a bomb. Tapping it sets it off
   inside that one cell, then a new bomb pops back in, ready again.
------------------------------------------ */

const BOMB_ART = `
<span class="bomb-art" aria-hidden="true">
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="48" cy="93" rx="24" ry="4" fill="#000" opacity="0.35"/>
    <circle cx="48" cy="62" r="30" fill="url(#bombBodyGrad)" stroke="#6b0a12" stroke-width="2"/>
    <path d="M22 74 L27 69 M25 78 L30 73" stroke="#7a0f18" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>
    <path d="M70 70 L76 64 M68 76 L74 70" stroke="#7a0f18" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>
    <ellipse cx="34" cy="47" rx="8" ry="4.5" transform="rotate(-35 34 47)" fill="#fff" opacity="0.35"/>
    <path d="M35 62 Q35 50 48 50 Q61 50 61 62 Q61 67 57 70 L57 76 L39 76 L39 70 Q35 67 35 62 Z" fill="#fff"/>
    <ellipse cx="42.5" cy="62" rx="4" ry="4.8" fill="#9b0f19"/>
    <ellipse cx="53.5" cy="62" rx="4" ry="4.8" fill="#9b0f19"/>
    <path d="M48 66 L45.5 71 L50.5 71 Z" fill="#9b0f19"/>
    <path d="M43.5 73 V76 M48 73 V76 M52.5 73 V76" stroke="#9b0f19" stroke-width="1.4"/>
    <ellipse cx="48" cy="34" rx="12" ry="5.5" fill="#3a3f47" stroke="#15171b" stroke-width="1.5"/>
    <ellipse cx="48" cy="33" rx="6.5" ry="2.6" fill="#0f1114"/>
    <path d="M48 33 Q54 22 66 20" fill="none" stroke="#f1f1f1" stroke-width="4" stroke-linecap="round"/>
    <path d="M48 33 Q54 22 66 20" fill="none" stroke="#8a8f98" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 5"/>
    <g class="bomb-flame">
      <path d="M67 20 C58 18 58 8 64 2 C64 8 69 8 71 4 C77 8 77 16 73 20 C71 23 69 24 67 20 Z" fill="#ff7a00"/>
      <path d="M67 19 C62 17 62 11 66 7 C67 10 70 10 71 8 C74 11 73 16 70 19 C69 21 68 21 67 19 Z" fill="#ffc21a"/>
      <path d="M67 18 C65 16 66 13 68 11 C69 13 70 14 69 17 C69 18 68 19 67 18 Z" fill="#fff6c8"/>
    </g>
    <g class="bomb-glint" fill="#ffe27a">
      <circle cx="76" cy="10" r="1.6"/>
      <circle cx="58" cy="6" r="1.3"/>
      <circle cx="79" cy="20" r="1.2"/>
    </g>
  </svg>
</span>
<span class="bomb-fx" aria-hidden="true">
  <i class="fx-flash"></i>
  <i class="fx-ring"></i>
  <i class="fx-ring two"></i>
  <i class="fx-smoke"></i>
  <i class="fx-spark" style="--a:0deg"></i>
  <i class="fx-spark" style="--a:45deg"></i>
  <i class="fx-spark" style="--a:90deg"></i>
  <i class="fx-spark" style="--a:135deg"></i>
  <i class="fx-spark" style="--a:180deg"></i>
  <i class="fx-spark" style="--a:225deg"></i>
  <i class="fx-spark" style="--a:270deg"></i>
  <i class="fx-spark" style="--a:315deg"></i>
</span>`;

function ensureBombDefs() {
  if (document.getElementById("bomb-defs")) return;

  const holder = document.createElement("div");

  holder.innerHTML = `
    <svg id="bomb-defs" width="0" height="0" aria-hidden="true"
         style="position:absolute;width:0;height:0;overflow:hidden">
      <defs>
        <radialGradient id="bombBodyGrad" cx="38%" cy="32%" r="80%">
          <stop offset="0%" stop-color="#ff6a5c"/>
          <stop offset="55%" stop-color="#e0212c"/>
          <stop offset="100%" stop-color="#a80f1b"/>
        </radialGradient>
      </defs>
    </svg>`;

  document.body.appendChild(holder.firstElementChild);
}

function igniteBomb(cell) {
  if (cell.classList.contains("boom")) return;

  cell.classList.remove("return");
  cell.classList.add("boom");

  setTimeout(() => {
    cell.classList.remove("boom");
    cell.classList.add("return");

    setTimeout(() => cell.classList.remove("return"), 550);
  }, 1000);
}

function decorateBombCell(cell) {
  ensureBombDefs();

  cell.classList.add("bomb-cell");
  cell.tabIndex = -1;
  cell.setAttribute("aria-label", "Bomb. Tap to set it off.");

  // Desynchronise the bombs so they don't all wobble in step.
  cell.style.setProperty("--bd", `-${(Math.random() * 2.5).toFixed(2)}s`);

  cell.innerHTML = BOMB_ART;

  // Keep keyboard focus where it is so typing into the puzzle
  // (and the mobile keyboard) isn't interrupted.
  cell.addEventListener("mousedown", event => event.preventDefault());
  cell.addEventListener("click", () => igniteBomb(cell));
}

/* ------------------------------------------
   CROSSWORD GAME CLASS
------------------------------------------ */

class CrosswordGame {

  constructor(puzzle, gridElement, acrossElement, downElement, options = {}) {

    this.puzzle = puzzle;
    this.gridElement = gridElement;
    this.acrossElement = acrossElement;
    this.downElement = downElement;

    this.grid = buildGrid(puzzle);
    this.size = puzzle.size || DEFAULT_SIZE;

    this.answers = Array.from(
      { length: this.size },
      () => Array(this.size).fill("")
    );

    this.selectedRow = 0;
    this.selectedCol = 0;
    this.direction = "across";

    this.started = false;
    this.completed = false;

    this.incorrectCells = new Set();

    this.maxHints = 3;
    this.hintsUsed = 0;

    this.onProgress = options.onProgress || function () { };
    this.onHintChange = options.onHintChange || function () { };

    this.render();
    this.onHintChange(this.maxHints - this.hintsUsed, this.maxHints);
  }

  render() {
    this.renderGrid();
    this.renderClues();
    this.selectFirstOpenCell();
    this.updateProgress();
  }

  // Bigger grids often have a blocked top-left corner, so start on
  // the first cell that can actually be typed into.
  selectFirstOpenCell() {
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const cell = this.grid[r][c];

        if (cell.black) continue;

        this.direction = cell.across !== null ? "across" : "down";
        this.selectCell(r, c);
        return;
      }
    }
  }

  renderGrid() {
    this.gridElement.innerHTML = "";

    this.gridElement.style.gridTemplateColumns =
      `repeat(${this.size}, 1fr)`;
    this.gridElement.dataset.size = this.size;

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {

        const cell = this.grid[r][c];

        const button = document.createElement("button");
        button.type = "button";
        button.className = "cell";

        button.dataset.row = r;
        button.dataset.col = c;

        button.setAttribute(
          "aria-label",
          cell.black
            ? "Blocked cell"
            : `Row ${r + 1}, column ${c + 1}`
        );

        if (cell.black) {
          button.classList.add("black");
          decorateBombCell(button);
        } else {

          if (cell.number !== null) {
            const number = document.createElement("span");
            number.className = "cell-number";
            number.textContent = cell.number;
            button.appendChild(number);
          }

          const letter = document.createElement("span");
          letter.className = "cell-letter";
          letter.textContent = this.answers[r][c];

          button.appendChild(letter);

          button.addEventListener("click", () => {
            if (
              this.selectedRow === r &&
              this.selectedCol === c
            ) {
              this.toggleDirection();
            } else {
              this.selectCell(r, c);
            }

            this.focusInputCapture();
          });
        }

        this.gridElement.appendChild(button);
      }
    }

    this.refreshCellStyles();
  }

  refreshCellStyles() {
    const cells = this.gridElement.querySelectorAll(".cell");

    cells.forEach(cell => {
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);

      if (this.grid[r][c].black) return;

      const letter = cell.querySelector(".cell-letter");

      if (letter) {
        letter.textContent = this.answers[r][c];
      }

      cell.classList.remove(
        "selected",
        "word-selected",
        "correct",
        "incorrect"
      );

      const inWord = this.isInSelectedWord(r, c);

      if (inWord) {
        cell.classList.add("word-selected");
      }

      if (
        r === this.selectedRow &&
        c === this.selectedCol
      ) {
        cell.classList.add("selected");
      }

      if (this.incorrectCells.has(`${r},${c}`)) {
        cell.classList.add("incorrect");
      }
    });
  }

  isInSelectedWord(r, c) {
    const wordIndex = this.getSelectedWordIndex();

    if (wordIndex === null) return false;

    const word = this.puzzle.words[wordIndex];

    if (word.direction === "across") {
      return r === word.row &&
        c >= word.col &&
        c < word.col + word.word.length;
    }

    return c === word.col &&
      r >= word.row &&
      r < word.row + word.word.length;
  }

  getSelectedWordIndex() {
    const cell = this.grid[this.selectedRow][this.selectedCol];

    if (!cell || cell.black) return null;

    return this.direction === "across"
      ? cell.across
      : cell.down;
  }

  selectCell(r, c) {
    if (!this.grid[r] || !this.grid[r][c]) return;
    if (this.grid[r][c].black) return;

    this.selectedRow = r;
    this.selectedCol = c;

    this.refreshCellStyles();
    this.highlightActiveClue();
  }

  focusInputCapture() {
    const input = document.getElementById("key-capture");
    if (!input) return;

    input.value = "";

    // Only call focus() if it isn't already focused, to avoid
    // needlessly re-triggering the mobile keyboard on every tap.
    if (document.activeElement !== input) {
      input.focus({ preventScroll: true });
    }
  }

  toggleDirection() {
    const cell = this.grid[this.selectedRow][this.selectedCol];

    if (!cell) return;

    if (
      this.direction === "across" &&
      cell.down !== null
    ) {
      this.direction = "down";
    } else if (
      this.direction === "down" &&
      cell.across !== null
    ) {
      this.direction = "across";
    } else if (cell.across !== null) {
      this.direction = "across";
    } else if (cell.down !== null) {
      this.direction = "down";
    }

    this.refreshCellStyles();
    this.highlightActiveClue();
  }

  moveNext() {
    let r = this.selectedRow;
    let c = this.selectedCol;

    const delta = this.direction === "across"
      ? [0, 1]
      : [1, 0];

    for (let i = 0; i < this.size; i++) {
      r += delta[0];
      c += delta[1];

      if (
        r >= 0 &&
        c >= 0 &&
        r < this.size &&
        c < this.size &&
        !this.grid[r][c].black
      ) {
        this.selectCell(r, c);
        return;
      }
    }
  }

  movePrevious() {
    let r = this.selectedRow;
    let c = this.selectedCol;

    const delta = this.direction === "across"
      ? [0, -1]
      : [-1, 0];

    for (let i = 0; i < this.size; i++) {
      r += delta[0];
      c += delta[1];

      if (
        r >= 0 &&
        c >= 0 &&
        r < this.size &&
        c < this.size &&
        !this.grid[r][c].black
      ) {
        this.selectCell(r, c);
        return;
      }
    }
  }

  handleKey(key) {
    if (this.completed) return;

    if (key === "ArrowRight") {
      this.direction = "across";
      this.moveNext();
      return;
    }

    if (key === "ArrowLeft") {
      this.direction = "across";
      this.movePrevious();
      return;
    }

    if (key === "ArrowDown") {
      this.direction = "down";
      this.moveNext();
      return;
    }

    if (key === "ArrowUp") {
      this.direction = "down";
      this.movePrevious();
      return;
    }

    if (key === "Backspace") {
      const r = this.selectedRow;
      const c = this.selectedCol;

      if (this.answers[r][c]) {
        this.answers[r][c] = "";
        this.incorrectCells.delete(`${r},${c}`);
      } else {
        this.movePrevious();
        this.answers[this.selectedRow][this.selectedCol] = "";
        this.incorrectCells.delete(
          `${this.selectedRow},${this.selectedCol}`
        );
      }

      this.refreshCellStyles();
      this.updateProgress();
      return;
    }

    if (/^[a-zA-Z]$/.test(key)) {
      if (!this.started) this.started = true;

      this.answers[this.selectedRow][this.selectedCol] =
        key.toUpperCase();

      this.incorrectCells.delete(
        `${this.selectedRow},${this.selectedCol}`
      );

      this.refreshCellStyles();
      this.updateProgress();
      this.moveNext();
    }
  }

  renderClues() {
    this.acrossElement.innerHTML = "";
    this.downElement.innerHTML = "";

    this.puzzle.words.forEach((word, index) => {

      const cell = this.grid[word.row][word.col];

      const button = document.createElement("button");
      button.type = "button";
      button.className = "clue-item";
      button.dataset.wordIndex = index;

      const number = document.createElement("span");
      number.className = "clue-number";
      number.textContent = cell.number || "";

      const text = document.createElement("span");
      text.className = "clue-text";
      text.textContent = word.clue;

      button.append(number, text);

      button.addEventListener("click", () => {
        this.direction = word.direction;
        this.selectCell(word.row, word.col);
        this.focusInputCapture();
      });

      if (word.direction === "across") {
        this.acrossElement.appendChild(button);
      } else {
        this.downElement.appendChild(button);
      }
    });
  }

  highlightActiveClue() {
    const wordIndex = this.getSelectedWordIndex();

    const allClues = [
      ...this.acrossElement.querySelectorAll(".clue-item"),
      ...this.downElement.querySelectorAll(".clue-item")
    ];

    allClues.forEach(button => {
      const isActive =
        wordIndex !== null &&
        Number(button.dataset.wordIndex) === wordIndex;

      button.classList.toggle("active", isActive);
    });
  }

  updateProgress() {
    let filled = 0;
    let total = 0;

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (!this.grid[r][c].black) {
          total++;

          if (this.answers[r][c]) {
            filled++;
          }
        }
      }
    }

    this.onProgress(filled, total);

    // Note: completion is intentionally NOT auto-detected here.
    // The player must click Check to find out the puzzle is solved —
    // see checkAnswers() below, which is the only place that sets
    // this.completed.
  }

  isCorrect() {
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.grid[r][c].black) continue;

        if (
          this.answers[r][c] !== this.grid[r][c].letter
        ) {
          return false;
        }
      }
    }

    return true;
  }

  checkAnswers() {
    let filled = 0;
    let correct = 0;
    let total = 0;

    this.incorrectCells.clear();

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {

        if (this.grid[r][c].black) continue;

        total++;

        if (this.answers[r][c]) {
          filled++;

          if (
            this.answers[r][c] === this.grid[r][c].letter
          ) {
            correct++;
          } else {
            this.incorrectCells.add(`${r},${c}`);
          }
        }
      }
    }

    this.refreshCellStyles();

    if (filled === total && correct === total) {
      this.completed = true;
    }

    return { filled, correct, total };
  }

  revealHint() {
    if (this.hintsUsed >= this.maxHints) {
      return { used: false, hintsLeft: 0 };
    }

    let r = this.selectedRow;
    let c = this.selectedCol;

    // If the currently selected cell is already filled correctly,
    // find another empty or wrong cell instead so the hint always
    // does something visible, even right after using Check.
    if (
      !this.grid[r] ||
      !this.grid[r][c] ||
      this.grid[r][c].black ||
      this.answers[r][c] === this.grid[r][c].letter
    ) {
      const target = this.findHintTarget();

      if (!target) {
        return { used: false, hintsLeft: this.maxHints - this.hintsUsed };
      }

      r = target.row;
      c = target.col;
      this.selectCell(r, c);
    }

    this.answers[r][c] = this.grid[r][c].letter;
    this.incorrectCells.delete(`${r},${c}`);

    this.hintsUsed++;

    this.refreshCellStyles();
    this.updateProgress();

    const hintsLeft = this.maxHints - this.hintsUsed;
    this.onHintChange(hintsLeft, this.maxHints);

    return { used: true, hintsLeft };
  }

  findHintTarget() {
    // Prefer an unfinished cell within the currently selected word.
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.grid[r][c].black) continue;
        if (!this.isInSelectedWord(r, c)) continue;

        if (this.answers[r][c] !== this.grid[r][c].letter) {
          return { row: r, col: c };
        }
      }
    }

    // Otherwise, scan the whole grid for any unfinished cell.
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.grid[r][c].black) continue;

        if (this.answers[r][c] !== this.grid[r][c].letter) {
          return { row: r, col: c };
        }
      }
    }

    return null;
  }

  clear() {
    this.answers = Array.from(
      { length: this.size },
      () => Array(this.size).fill("")
    );

    this.incorrectCells.clear();
    this.completed = false;
    this.refreshCellStyles();
    this.updateProgress();
  }
}

// ------------------------------------------
// KEYBOARD INPUT (physical + mobile)
// Call this once per page with a function that returns whichever
// CrosswordGame instance is currently active on that page (there's
// only ever one per page now — dailyGame on daily.html, sharedGame
// on shared.html — unlike the old single-page version, which had to
// check which section was "active" inside one shared document).
//
// The hidden #key-capture input is focused whenever a grid cell or
// clue is tapped (see focusInputCapture() on CrosswordGame). That
// focus is what makes mobile browsers pop up their on-screen
// keyboard — plain <div>/<button> cells with only a document-level
// keydown listener never trigger it, since there's no real focused
// text field for the OS to attach a keyboard to.
// ------------------------------------------

function wireUpKeyboardInput(getActiveGame) {

  document.addEventListener("keydown", event => {
    if (event.target.matches("input, textarea")) return;

    const game = getActiveGame();
    if (!game) return;

    if (
      event.key.length === 1 ||
      event.key === "Backspace" ||
      event.key.startsWith("Arrow")
    ) {
      event.preventDefault();
      game.handleKey(event.key);
    }
  });

  const keyCaptureInput = $("key-capture");
  if (!keyCaptureInput) return;

  // Backspace and arrow keys are reliably reported by keydown, even
  // on mobile on-screen keyboards, so handle them here directly.
  keyCaptureInput.addEventListener("keydown", event => {
    const game = getActiveGame();
    if (!game) return;

    if (event.key === "Backspace" || event.key.startsWith("Arrow")) {
      event.preventDefault();
      game.handleKey(event.key);
      keyCaptureInput.value = "";
    }
  });

  // Letters are handled via the "input" event instead of keydown,
  // since virtual/IME keyboards don't always fire a usable keydown
  // for character keys, but always fire "input" once a character
  // actually lands in the field.
  keyCaptureInput.addEventListener("input", () => {
    const game = getActiveGame();
    const value = keyCaptureInput.value;

    keyCaptureInput.value = "";

    if (!game || !value) return;

    const letter = value[value.length - 1];

    if (/^[a-zA-Z]$/.test(letter)) {
      game.handleKey(letter);
    }
  });
}

// ------------------------------------------
// ANALYTICS & ADS
// Each page is now a real, separately-loaded document, so a normal
// Google Analytics pageview already fires on every visit — no more
// manual single-page-app tracking needed. This just adds a few
// meaningful custom events on top (solving a puzzle, creating one,
// sharing a link), and starts each AdSense ad unit exactly once.
// ------------------------------------------

function trackEvent(name, params) {
  if (typeof gtag !== "function") return;
  gtag("event", name, params || {});
}

function updateHintButton(buttonId, hintsLeft) {
  const button = $(buttonId);

  button.textContent = hintsLeft > 0
    ? `💡 Hint (${hintsLeft} left)`
    : "💡 No hints left";

  button.disabled = hintsLeft <= 0;
}

function initAds() {
  document.querySelectorAll("ins.adsbygoogle").forEach(ins => {
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
      // AdSense may be blocked (ad blocker) or not yet approved —
      // fail silently rather than break the page.
    }
  });
}

/* ------------------------------------------
   WORD SEARCH GENERATOR
   Places each word once, in a random position and one of 8
   directions, letting words cross if their letters agree. Unlike
   the crossword generator, a word that simply can't fit is skipped
   rather than failing the whole puzzle — word search grids don't
   need every word to interlock.
------------------------------------------ */

function generateWordSearch(words, size = 12) {

  const DIRECTIONS = [
    [0, 1], [0, -1], [1, 0], [-1, 0],
    [1, 1], [1, -1], [-1, 1], [-1, -1]
  ];

  const grid = Array.from({ length: size }, () => Array(size).fill(null));

  const sorted = words
    .map(word => cleanWord(word))
    .filter(word => word.length >= 3 && word.length <= size)
    .sort((a, b) => b.length - a.length);

  function canPlace(word, row, col, dr, dc) {
    for (let i = 0; i < word.length; i++) {
      const r = row + dr * i;
      const c = col + dc * i;

      if (r < 0 || c < 0 || r >= size || c >= size) return false;

      const existing = grid[r][c];
      if (existing !== null && existing !== word[i]) return false;
    }
    return true;
  }

  function place(word, row, col, dr, dc) {
    const cells = [];

    for (let i = 0; i < word.length; i++) {
      const r = row + dr * i;
      const c = col + dc * i;

      grid[r][c] = word[i];
      cells.push([r, c]);
    }

    return cells;
  }

  const placedWords = [];

  sorted.forEach(word => {

    const candidates = [];

    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        DIRECTIONS.forEach(([dr, dc]) => {
          if (canPlace(word, row, col, dr, dc)) {
            candidates.push({ row, col, dr, dc });
          }
        });
      }
    }

    if (candidates.length === 0) return; // skip words that don't fit

    const choice = candidates[Math.floor(Math.random() * candidates.length)];
    const cells = place(word, choice.row, choice.col, choice.dr, choice.dc);

    placedWords.push({ word, cells });
  });

  // Fill every remaining empty cell with a random letter.
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === null) {
        grid[r][c] = ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
      }
    }
  }

  return { size, grid, words: placedWords };
}

/* ------------------------------------------
   WORD SEARCH GAME CLASS
   Renders the letter grid and word list, and handles selecting a
   straight line of cells (by mouse drag, touch drag, or tap-tap) to
   find a word.
------------------------------------------ */

class WordSearchGame {

  constructor(puzzle, gridElement, wordListElement, options = {}) {
    this.puzzle = puzzle;
    this.size = puzzle.size;
    this.gridElement = gridElement;
    this.wordListElement = wordListElement;

    this.onProgress = options.onProgress || function () { };
    this.onComplete = options.onComplete || function () { };
    this.onHintChange = options.onHintChange || function () { };

    this.foundWords = new Set();
    this.cellButtons = [];

    this.dragging = false;
    this.startCell = null;
    this.currentCell = null;
    this.tapStartCell = null; // supports tap-start, tap-end as an alternative to dragging

    this.maxHints = 3;
    this.hintsUsed = 0;

    this.render();
    this.attachInputHandlers();
    this.onHintChange(this.maxHints - this.hintsUsed, this.maxHints);
  }

  render() {

    this.gridElement.innerHTML = "";
    this.gridElement.style.gridTemplateColumns = `repeat(${this.size}, 1fr)`;
    this.gridElement.dataset.size = this.size;

    this.cellButtons = [];

    for (let r = 0; r < this.size; r++) {
      const row = [];

      for (let c = 0; c < this.size; c++) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ws-cell";
        button.textContent = this.puzzle.grid[r][c];
        button.dataset.row = r;
        button.dataset.col = c;

        this.gridElement.appendChild(button);
        row.push(button);
      }

      this.cellButtons.push(row);
    }

    this.renderWordList();
  }

  renderWordList() {
    this.wordListElement.innerHTML = "";

    this.puzzle.words.forEach(item => {
      const chip = document.createElement("span");
      chip.className = "ws-word";
      chip.textContent = item.word;

      if (this.foundWords.has(item.word)) {
        chip.classList.add("found");
      }

      this.wordListElement.appendChild(chip);
    });
  }

  attachInputHandlers() {

    const cellFromPoint = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return el ? el.closest(".ws-cell") : null;
    };

    const cellAt = (row, col) =>
      this.cellButtons[row] && this.cellButtons[row][col];

    const isStraightLine = (dr, dc) =>
      dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc);

    this.gridElement.addEventListener("pointerdown", event => {
      const cell = event.target.closest(".ws-cell");
      if (!cell) return;

      event.preventDefault();

      const row = Number(cell.dataset.row);
      const col = Number(cell.dataset.col);

      // A second tap on a different cell, after tapping a start cell
      // without dragging, completes a tap-tap selection.
      if (this.tapStartCell && !this.dragging) {
        this.startCell = this.tapStartCell;
        this.currentCell = { row, col };
        this.tapStartCell = null;
        this.updateSelectionHighlight();
        this.commitSelection();
        return;
      }

      this.dragging = true;
      this.startCell = { row, col };
      this.currentCell = { row, col };
      this.tapStartCell = null;

      this.updateSelectionHighlight();
    });

    this.gridElement.addEventListener("pointermove", event => {
      if (!this.dragging) return;

      const cell = cellFromPoint(event.clientX, event.clientY);
      if (!cell) return;

      const row = Number(cell.dataset.row);
      const col = Number(cell.dataset.col);

      const dr = row - this.startCell.row;
      const dc = col - this.startCell.col;

      if (!isStraightLine(dr, dc)) return; // ignore, keep last valid line

      this.currentCell = { row, col };
      this.updateSelectionHighlight();
    });

    const endDrag = () => {
      if (!this.dragging) return;

      this.dragging = false;

      const moved =
        this.startCell.row !== this.currentCell.row ||
        this.startCell.col !== this.currentCell.col;

      if (moved) {
        this.commitSelection();
      } else {
        // No drag happened — treat this as the first tap of a
        // tap-tap selection instead (useful on mobile).
        this.tapStartCell = this.startCell;
        this.clearSelectionHighlight();
        cellAt(this.startCell.row, this.startCell.col)
          .classList.add("ws-selecting");
      }
    };

    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  }

  getSelectedLine() {
    if (!this.startCell || !this.currentCell) return [];

    const { row: r0, col: c0 } = this.startCell;
    const { row: r1, col: c1 } = this.currentCell;

    const dr = r1 - r0;
    const dc = c1 - c0;

    const steps = Math.max(Math.abs(dr), Math.abs(dc));
    if (steps === 0) return [[r0, c0]];

    const stepR = dr === 0 ? 0 : dr / Math.abs(dr);
    const stepC = dc === 0 ? 0 : dc / Math.abs(dc);

    const cells = [];
    for (let i = 0; i <= steps; i++) {
      cells.push([r0 + stepR * i, c0 + stepC * i]);
    }

    return cells;
  }

  updateSelectionHighlight() {
    this.clearSelectionHighlight();

    this.getSelectedLine().forEach(([r, c]) => {
      const button = this.cellButtons[r] && this.cellButtons[r][c];
      if (button) button.classList.add("ws-selecting");
    });
  }

  clearSelectionHighlight() {
    this.gridElement.querySelectorAll(".ws-selecting").forEach(el => {
      el.classList.remove("ws-selecting");
    });
  }

  commitSelection() {
    const cells = this.getSelectedLine();
    const key = cells.map(([r, c]) => `${r},${c}`).join("|");
    const reversedKey = cells.slice().reverse()
      .map(([r, c]) => `${r},${c}`).join("|");

    const match = this.puzzle.words.find(item => {
      if (this.foundWords.has(item.word)) return false;

      const itemKey = item.cells.map(([r, c]) => `${r},${c}`).join("|");
      return itemKey === key || itemKey === reversedKey;
    });

    this.clearSelectionHighlight();

    if (match) {
      this.foundWords.add(match.word);

      match.cells.forEach(([r, c]) => {
        const button = this.cellButtons[r] && this.cellButtons[r][c];
        if (button) button.classList.add("ws-found");
      });

      this.renderWordList();
      this.onProgress(this.foundWords.size, this.puzzle.words.length);

      if (this.foundWords.size === this.puzzle.words.length) {
        this.onComplete();
      }
    }

    this.startCell = null;
    this.currentCell = null;
  }

  // Briefly flashes the starting cell of a random unfound word.
  revealHint() {
    if (this.hintsUsed >= this.maxHints) {
      return { used: false, hintsLeft: 0 };
    }

    const remaining = this.puzzle.words.filter(
      item => !this.foundWords.has(item.word)
    );

    if (remaining.length === 0) {
      return { used: false, hintsLeft: this.maxHints - this.hintsUsed };
    }

    const target = remaining[Math.floor(Math.random() * remaining.length)];
    const [r, c] = target.cells[0];
    const button = this.cellButtons[r] && this.cellButtons[r][c];

    if (button) {
      button.classList.add("ws-hint");
      setTimeout(() => button.classList.remove("ws-hint"), 1500);
    }

    this.hintsUsed++;

    const hintsLeft = this.maxHints - this.hintsUsed;
    this.onHintChange(hintsLeft, this.maxHints);

    return { used: true, hintsLeft };
  }
}

/* ------------------------------------------
   GAMES REGISTRY
   The single place that lists every game on the site. Add a new
   game here — plus its own page and engine code — and it shows up
   automatically in the footer and in the Home page's game cards.
   No other page needs to change.
------------------------------------------ */

const GAMES = [
  {
    id: "daily",
    href: "daily.html",
    footerLabel: "Crossword",
    badge: "Daily Crossword",
    categories: ["puzzle", "word"],
    cardHtml: `
      <div class="game-promo-card crossword-promo">
        <div class="game-promo-card__hud">
          <span class="game-promo-card__badge">Crossword challenge</span>
          <span class="crossword-promo__level">5×5 — 8×8</span>
        </div>
        <div class="crossword-promo__scene" aria-hidden="true">
          <div class="preview-grid crossword-promo__grid" id="home-preview-grid"></div>
          <div class="crossword-promo__clues">
            <span><b>01</b> ACROSS</span>
            <span><b>02</b> DOWN</span>
            <span class="crossword-promo__ready">READY TO SOLVE</span>
          </div>
        </div>
        <div class="game-promo-card__copy">
          <h3>Crack the clues.<br>Complete the grid.</h3>
          <p>Connect Across and Down answers, use a hint when you need one, and take on a fresh mix of puzzles.</p>
        </div>
        <div class="game-promo-card__actions">
          <a class="game-promo-card__button" href="daily.html" aria-label="Start solving the Daily Crossword">Start solving <span aria-hidden="true">→</span></a>
          <a class="game-promo-card__button game-promo-card__button--secondary" href="create.html" aria-label="Create a custom crossword puzzle">Create puzzle <span aria-hidden="true">＋</span></a>
        </div>
      </div>`,
    renderPreview: renderHomePreview
  },
  {
    id: "wordsearch",
    href: "wordsearch.html",
    footerLabel: "Word Search",
    badge: "Word Search",
    categories: ["puzzle", "word"],
    cardHtml: `
      <a class="game-promo-card wordsearch-promo" href="wordsearch.html" aria-label="Play the themed Word Search">
        <div class="game-promo-card__hud">
          <span class="game-promo-card__badge">Word search</span>
          <span class="wordsearch-promo__radar"><i></i> SCANNING</span>
        </div>
        <div class="wordsearch-promo__scene" aria-hidden="true">
          <div class="preview-grid wordsearch-promo__grid" id="home-ws-preview"></div>
          <div class="wordsearch-promo__target">WORD<br><b>FOUND</b><span>+100</span></div>
          <span class="wordsearch-promo__scanline"></span>
        </div>
        <div class="game-promo-card__copy">
          <h3>Find the words.<br>Beat the grid.</h3>
          <p>Scan a themed letter grid, mark hidden words, and switch themes whenever you’re ready for another round.</p>
        </div>
        <span class="game-promo-card__button">Start searching <span aria-hidden="true">→</span></span>
      </a>`,
    renderPreview: renderWordSearchPreview
  },
  {
    id: "snakesladders-single",
    href: "snakesladders-single.html",
    footerLabel: "Snakes &amp; Ladders",
    badge: "Snakes & Ladders",
    categories: ["board"],
    cardHtml: `
      <a class="game-promo-card sl-promo" href="snakesladders-single.html" aria-label="Play Snakes and Ladders">
        <div class="game-promo-card__hud">
          <span class="game-promo-card__badge">Classic board game</span>
          <span class="sl-promo__players">1–4 PLAYERS</span>
        </div>
        <div class="sl-promo__scene" aria-hidden="true">
          <div class="sl-promo__board">
            <span class="sl-promo__tile">21</span><span class="sl-promo__tile">22</span><span class="sl-promo__tile sl-promo__ladder-end">23</span><span class="sl-promo__tile">24</span><span class="sl-promo__tile sl-promo__goal">25</span>
            <span class="sl-promo__tile">20</span><span class="sl-promo__tile">19</span><span class="sl-promo__tile">18</span><span class="sl-promo__tile">17</span><span class="sl-promo__tile">16</span>
            <span class="sl-promo__tile">11</span><span class="sl-promo__tile sl-promo__ladder-start">12</span><span class="sl-promo__tile">13</span><span class="sl-promo__tile sl-promo__ladder-end">14</span><span class="sl-promo__tile">15</span>
            <span class="sl-promo__tile">10</span><span class="sl-promo__tile">9</span><span class="sl-promo__tile sl-promo__snake-end">8</span><span class="sl-promo__tile">7</span><span class="sl-promo__tile">6</span>
            <span class="sl-promo__tile">1</span><span class="sl-promo__tile">2</span><span class="sl-promo__tile">3</span><span class="sl-promo__tile sl-promo__ladder-start">4</span><span class="sl-promo__tile">5</span>
            <svg class="sl-promo__routes" viewBox="0 0 100 100" preserveAspectRatio="none">
              <g class="sl-promo__ladder">
                <path d="M70 90 L70 50 M66 90 L66 50 M66 82 L70 82 M66 72 L70 72 M66 62 L70 62"/>
                <path d="M10 50 L30 10 M6 48 L26 8 M8 42 L12 44 M13 32 L17 34 M18 22 L22 24"/>
              </g>
              <path class="sl-promo__snake" d="M70 10 C91 17 42 23 62 37 S42 54 57 65 S53 81 50 90"/>
              <circle class="sl-promo__snake-head" cx="70" cy="10" r="3.2"/>
            </svg>
            <span class="sl-promo__token"></span>
          </div>
          <div class="sl-promo__side">
            <span class="sl-promo__die">⚄</span>
            <span class="sl-promo__roll">YOUR TURN</span>
            <span class="sl-promo__arrow">ROLL <b>→</b></span>
            <span class="sl-promo__finish">RACE TO 100</span>
          </div>
        </div>
        <div class="game-promo-card__copy">
          <h3>Roll the dice.<br>Race to the top.</h3>
          <p>Climb ladders, dodge snakes, and make the winning move in a classic board-game showdown.</p>
        </div>
        <span class="game-promo-card__button">Start climbing <span aria-hidden="true">→</span></span>
      </a>`,
    renderPreview: () => { }
  },
  {
    id: "slice",
    href: "slice.html",
    footerLabel: "Slice",
    badge: "Slice",
    categories: ["arcade"],
    // Fully custom card markup (styled by .sx-* rules in styles.css)
    cardHtml: `
    <a class="sx-card" href="slice.html" aria-label="Play Slice, the fruit slicing game">
  <div class="sx-logo" aria-hidden="true"><span>S</span><span>l</span><span>i</span><span>c</span><span>e</span></div>
  <div class="sx-art" aria-hidden="true">
    <span class="sx-f a">🍊</span><span class="sx-f b">🥕</span><span class="sx-f c">🍓</span><span class="sx-f d">💣</span>
    <span class="sx-wm h1">🍉</span><span class="sx-wm h2">🍉</span>
    <span class="sx-slash"></span>
    <span class="sx-d" style="width:10px;height:10px;left:44%;top:30%"></span>
    <span class="sx-d" style="width:7px;height:7px;left:58%;top:64%"></span>
    <span class="sx-d" style="width:12px;height:12px;left:36%;top:58%"></span>
    <span class="sx-d" style="width:6px;height:6px;left:64%;top:36%"></span>
  </div>
  <span class="sx-tag">Arcade Game</span>
  <h3 class="sx-title">Swipe. Slice. Splash!</h3>
  <p class="sx-desc">Slice juicy fruits and veggies, dodge the bombs and grab power-ups. Three game modes and new blades to unlock.</p>
  <span class="sx-btn">Start Slicing →</span>
</a>`,
    renderPreview: () => { }
  },
  {
    id: "neon-range",
    href: "crossworld_neon_word_range.html",
    footerLabel: "Neon Word Range",
    badge: "Word Shooter",
    categories: ["arcade", "word"],
    cardHtml: `
      <a href="crossworld_neon_word_range.html" style="
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        text-decoration: none;
        background: radial-gradient(circle at 50% 25%, #161b33 0%, #090b14 75%, #05060b 100%);
        border: 2px solid rgba(0, 240, 255, 0.35);
        border-radius: 20px;
        padding: 36px 28px;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25), inset 0 0 32px rgba(0, 240, 255, 0.08);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
        position: relative;
        overflow: hidden;
        box-sizing: border-box;
        min-height: 410px;
        transition: transform 0.2s ease, box-shadow 0.2s ease;
      "
      onmouseover="this.style.transform='translateY(-4px)'; this.style.boxShadow='0 18px 36px rgba(0, 240, 255, 0.18), inset 0 0 36px rgba(0, 240, 255, 0.14)';"
      onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 12px 30px rgba(0, 0, 0, 0.25), inset 0 0 32px rgba(0, 240, 255, 0.08)';">

        <!-- Subtle Background Grid Overlay -->
        <div style="
          position: absolute;
          inset: 0;
          background-image: linear-gradient(rgba(0, 240, 255, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 240, 255, 0.06) 1px, transparent 1px);
          background-size: 26px 26px;
          pointer-events: none;
        "></div>

        <!-- Game Title -->
        <div style="
          position: relative;
          z-index: 1;
          font-size: 26px;
          font-weight: 900;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          color: #ffffff;
          text-shadow: 0 0 10px rgba(0, 240, 255, 0.85), 0 0 22px rgba(255, 42, 133, 0.6);
          margin-bottom: 18px;
        ">
          NEON <span style="color: #00f0ff;">WORD</span> RANGE
        </div>

        <!-- Center Graphic: Shooting Range Preview Box -->
        <div style="
          position: relative;
          z-index: 1;
          width: 220px;
          height: 124px;
          background: linear-gradient(180deg, #0c1022 0%, #131936 100%);
          border: 1.5px solid rgba(0, 240, 255, 0.45);
          border-radius: 14px;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.5), inset 0 0 18px rgba(255, 42, 133, 0.15);
          margin-bottom: 18px;
          overflow: hidden;
        ">
          <!-- Laser Beam Diagonal -->
          <div style="
            position: absolute;
            width: 170px;
            height: 3px;
            background: linear-gradient(90deg, transparent, #00f0ff, #ffffff);
            box-shadow: 0 0 10px #00f0ff, 0 0 18px #00f0ff;
            top: 66px;
            left: 24px;
            transform: rotate(-22deg);
          "></div>

          <!-- Neon Tile 1 (Cyan) -->
          <div style="
            position: absolute;
            top: 16px;
            left: 22px;
            width: 34px;
            height: 34px;
            border-radius: 8px;
            background: rgba(0, 240, 255, 0.12);
            border: 1.5px solid #00f0ff;
            box-shadow: 0 0 12px rgba(0, 240, 255, 0.6);
            color: #00f0ff;
            font-weight: 800;
            font-size: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
          ">W</div>

          <!-- Neon Tile 2 (Target in Crosshair - Magenta) -->
          <div style="
            position: absolute;
            top: 32px;
            left: 93px;
            width: 38px;
            height: 38px;
            border-radius: 9px;
            background: rgba(255, 42, 133, 0.18);
            border: 2px solid #ff2a85;
            box-shadow: 0 0 16px rgba(255, 42, 133, 0.85);
            color: #ffffff;
            font-weight: 900;
            font-size: 18px;
            display: flex;
            align-items: center;
            justify-content: center;
          ">X</div>

          <!-- Tactical Crosshair Ring over Target -->
          <div style="
            position: absolute;
            top: 23px;
            left: 84px;
            width: 56px;
            height: 56px;
            border-radius: 50%;
            border: 1.5px dashed #00f0ff;
            box-shadow: 0 0 10px rgba(0, 240, 255, 0.5);
            pointer-events: none;
          "></div>

          <!-- Neon Tile 3 (Emerald) -->
          <div style="
            position: absolute;
            bottom: 16px;
            left: 34px;
            width: 32px;
            height: 32px;
            border-radius: 8px;
            background: rgba(0, 255, 157, 0.12);
            border: 1.5px solid #00ff9d;
            box-shadow: 0 0 12px rgba(0, 255, 157, 0.55);
            color: #00ff9d;
            font-weight: 800;
            font-size: 15px;
            display: flex;
            align-items: center;
            justify-content: center;
          ">Q</div>

          <!-- Glitch Bomb Hazard -->
          <div style="
            position: absolute;
            bottom: 18px;
            right: 22px;
            width: 34px;
            height: 34px;
            border-radius: 50%;
            background: rgba(255, 59, 48, 0.16);
            border: 1.5px solid #ff3b30;
            box-shadow: 0 0 12px rgba(255, 59, 48, 0.7);
            font-size: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
          ">💣</div>
        </div>

        <!-- Category Pill Badge -->
        <div style="
          position: relative;
          z-index: 1;
          display: inline-block;
          background: #14192d;
          border: 1px solid rgba(0, 240, 255, 0.45);
          color: #00f0ff;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.6px;
          padding: 5px 14px;
          border-radius: 999px;
          margin-bottom: 14px;
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
        ">
          Word Shooter
        </div>

        <!-- Catchy Headline -->
        <h3 style="
          position: relative;
          z-index: 1;
          margin: 0 0 10px 0;
          font-size: 21px;
          font-weight: 800;
          color: #ffffff;
          letter-spacing: -0.2px;
        ">
          Aim. Shoot. Spell!
        </h3>

        <!-- Description -->
        <p style="
          position: relative;
          z-index: 1;
          margin: 0 0 22px 0;
          font-size: 13.5px;
          line-height: 1.5;
          color: #b8c4e0;
          max-width: 300px;
        ">
          Blast glowing letters to solve 1,100+ crossword clues, dodge glitch bombs, and rank up through 9 weapon tiers.
        </p>

        <!-- Primary CTA Button -->
        <span style="
          position: relative;
          z-index: 1;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          background: linear-gradient(135deg, #00f0ff 0%, #00b8d4 100%);
          color: #060913;
          font-size: 14px;
          font-weight: 800;
          padding: 11px 22px;
          border-radius: 10px;
          box-shadow: 0 4px 16px rgba(0, 240, 255, 0.4);
        ">
          Start Shooting &rarr;
        </span>

      </a>
    `,
    renderPreview: () => { }
  },
  {
    id: "clue-chaser",
    href: "clue_chaser.html",
    footerLabel: "Clue Chaser",
    badge: "Clue Chaser",
    categories: ["arcade", "word"],
    cardHtml: `
      <a href="clue_chaser.html" class="cc-game-card" aria-label="Play Clue Chaser">
        <div class="cc-card-title">CLUE <span>CHASER</span></div>
        <div class="cc-card-art">
          <canvas id="cc-preview-canvas" aria-hidden="true"></canvas>
        </div>
        <div class="cc-card-badges">
          <span class="cc-badge">NEW ARCADE</span>
          <span class="cc-mode-pill">REFLEX • CLUES</span>
        </div>
        <div class="cc-card-body">
          <h3 class="cc-card-heading">Race. Decode. Chase!</h3>
          <p class="cc-card-desc">Race down a neon vector grid, decode rapid-fire clues, and intercept matching answer trails.</p>
          <span class="cc-play-cta">PLAY <span aria-hidden="true">→</span></span>
        </div>
      </a>`,
    renderPreview: renderClueChaserPreview
  },
  {
    id: "doom-gambit",
    href: "doom_gambit.html",
    footerLabel: "Doom's Gambit",
    badge: "Doom's Gambit",
    categories: ["board"],
    cardHtml: `
      <a href="doom_gambit.html" class="dg-game-card" aria-label="Play Doom's Gambit, Latverian chess">
        <div class="dg-card-art" aria-hidden="true">
          <img class="dg-card-art__image" src="assets/blog/doom-gambit-background.webp" alt="" width="2160" height="1536" loading="lazy">
          <span class="dg-card-mist"></span>
          <span class="dg-card-eyes"><i></i><i></i></span>
        </div>
        <div class="dg-card-title">DOOM'S <span>GAMBIT</span></div>
        <div class="dg-card-badges">
          <span class="dg-badge">DARK FANTASY CHESS</span>
          <span class="dg-mode-pill">VS DOCTOR DOOM</span>
        </div>
        <div class="dg-card-body">
          <h3 class="dg-card-heading">Command. Sacrifice. Conquer.</h3>
          <p class="dg-card-desc">Play chess against Doctor Doom in a dark-fantasy Latverian arena. Choose an AI difficulty and plan your next move.</p>
          <span class="dg-play-cta">ENTER LATVERIA <span aria-hidden="true">→</span></span>
        </div>
      </a>`,
    renderPreview: () => { }
  },
  {
    id: "gravity-shift",
    href: "gravity_shift.html",
    footerLabel: "Gravity Shift",
    badge: "Gravity Shift",
    categories: ["arcade"],
    cardHtml: `
      <a href="gravity_shift.html" class="gs-game-card" aria-label="Play Gravity Shift">
        <div class="gs-card-title">GRAVITY <span>SHIFT</span></div>
        <div class="gs-card-art">
          <canvas id="gs-preview-canvas" aria-hidden="true"></canvas>
        </div>
        <div class="gs-card-badges">
          <span class="gs-badge">PHYSICS ARCADE</span>
          <span class="gs-mode-pill">1-TAP • REFLEX</span>
        </div>
        <div class="gs-card-body">
          <h3 class="gs-card-heading">Flip. Dodge. Survive!</h3>
          <p class="gs-card-desc">Tap to reverse gravity through spikes, lasers, and moving barriers with near-miss bonuses.</p>
          <span class="gs-play-cta">PLAY <span aria-hidden="true">→</span></span>
        </div>
      </a>`,
    renderPreview: renderGravityShiftPreview
  },
  {
    id: "little-dot",
    href: "little_box.html",
    footerLabel: "Little Dot",
    badge: "Little Dot",
    categories: ["arcade"],
    cardHtml: `
      <a href="little_box.html" class="ld-game-card" aria-label="Play Little Dot, a free cavern platform arcade game">
        <div class="ld-card-title">LITTLE <span>DOT</span></div>
        <div class="ld-card-art">
          <img class="ld-card-banner" src="assets/little-dot-banner.png" alt="Little Dot in a cavern beside spikes, a gear, and the glowing portal" width="972" height="402" loading="lazy">
        </div>
        <div class="ld-card-badges">
          <span class="ld-badge">CAVERN PLATFORMER</span>
          <span class="ld-mode-pill">JUMP • EXPLORE</span>
        </div>
        <div class="ld-card-body">
          <h3 class="ld-card-heading">Jump. Collect. Escape!</h3>
          <p class="ld-card-desc">Explore handcrafted chambers, collect diamonds, light checkpoints, and find the portal in an atmospheric platform arcade game.</p>
          <span class="ld-play-cta">PLAY LITTLE DOT <span aria-hidden="true">→</span></span>
        </div>
      </a>`,
    renderPreview: () => { }
  },
];

const GAME_DISPLAY_ORDER = [
  "little-dot",
  "doom-gambit",
  "gravity-shift",
  "neon-range",
  "slice",
  "daily",
  "wordsearch",
  "snakesladders-single",
  "clue-chaser"
];

GAMES.sort((a, b) => {
  const aOrder = GAME_DISPLAY_ORDER.indexOf(a.id);
  const bOrder = GAME_DISPLAY_ORDER.indexOf(b.id);
  return (aOrder < 0 ? GAME_DISPLAY_ORDER.length : aOrder) -
    (bOrder < 0 ? GAME_DISPLAY_ORDER.length : bOrder);
});

/* ------------------------------------------
   HOME PAGE PREVIEWS
   Small, non-interactive grids used only for the Home page cards.
   Guarded so they're harmless to include on every page.
------------------------------------------ */

function renderHomePreview() {
  const element = $("home-preview-grid");
  if (!element) return;

  const grid = buildGrid(DAILY_PUZZLE);
  const size = DAILY_PUZZLE.size;

  element.innerHTML = "";
  element.style.gridTemplateColumns = `repeat(${size}, 1fr)`;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = document.createElement("div");
      cell.className = "preview-cell";
      if (grid[r][c].black) cell.classList.add("black");
      element.appendChild(cell);
    }
  }
}

function renderWordSearchPreview() {
  const element = $("home-ws-preview");
  if (!element) return;

  const demoSize = 6;
  const puzzle = generateWordSearch(["FUN", "WORD", "GAME"], demoSize);
  const highlightedCells = new Set(
    puzzle.words.slice(0, 2).flatMap(item =>
      item.cells.map(([row, col]) => `${row}:${col}`)
    )
  );

  element.innerHTML = "";
  element.style.gridTemplateColumns = `repeat(${demoSize}, 1fr)`;

  for (let r = 0; r < demoSize; r++) {
    for (let c = 0; c < demoSize; c++) {
      const cell = document.createElement("div");
      cell.className = "preview-cell ws-preview-cell";
      if (highlightedCells.has(`${r}:${c}`)) {
        cell.classList.add("wordsearch-promo__hit");
      }
      cell.textContent = puzzle.grid[r][c];
      element.appendChild(cell);
    }
  }
}

function renderClueChaserPreview() {
  const canvas = $("cc-preview-canvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const card = canvas.closest(".cc-game-card");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let hovered = false;
  let progress = 0;

  function resizePreview() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawPreview() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) {
      requestAnimationFrame(drawPreview);
      return;
    }

    ctx.clearRect(0, 0, width, height);
    const centerX = width * .5;
    const topY = height * .24;
    const bottomY = height * .94;

    for (let lane = 0; lane < 4; lane++) {
      const laneOffset = (lane - 1.5) / 1.5;
      ctx.beginPath();
      ctx.moveTo(centerX + laneOffset * width * .14, topY);
      ctx.lineTo(centerX + laneOffset * width * .44, bottomY);
      ctx.strokeStyle = "rgba(0, 240, 255, 0.22)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    if (!reduceMotion) {
      progress = (progress + (hovered ? .022 : .011)) % 1;
    } else {
      progress = .58;
    }

    const laneOffset = (2 - 1.5) / 1.5;
    const depth = progress;
    const y = topY + (bottomY - topY) * Math.pow(depth, 1.3);
    const spread = width * (.14 + (.44 - .14) * Math.pow(depth, 1.2));
    const x = centerX + laneOffset * spread;
    const scale = .55 + depth * .65;

    ctx.beginPath();
    ctx.moveTo(centerX + laneOffset * width * .14, topY);
    ctx.lineTo(x, y);
    ctx.strokeStyle = "#00f0ff";
    ctx.lineWidth = 3 * scale;
    ctx.shadowBlur = 12;
    ctx.shadowColor = "#00f0ff";
    ctx.stroke();
    ctx.shadowBlur = 0;

    const pillWidth = 64 * scale;
    const pillHeight = 24 * scale;
    const pillX = x - pillWidth / 2;
    const pillY = y - pillHeight / 2;
    const radius = 6 * scale;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillWidth, pillHeight, radius);
    ctx.fillStyle = "rgba(7, 15, 30, 0.92)";
    ctx.strokeStyle = "#00f0ff";
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(10 * scale)}px "Orbitron", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MARS", x, y + .5);

    if (!reduceMotion) {
      requestAnimationFrame(drawPreview);
    }
  }

  if (card && !reduceMotion) {
    card.addEventListener("pointerenter", () => { hovered = true; });
    card.addEventListener("pointerleave", () => { hovered = false; });
  }

  window.addEventListener("resize", resizePreview);
  resizePreview();
  drawPreview();
}

function renderGravityShiftPreview(canvas = $("gs-preview-canvas")) {
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const card = canvas.closest(".gs-game-card, .hero-console");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let hovered = false;
  let scroll = 0;
  const trail = [];

  function resizePreview() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawSpikeCluster(startX, railY, onFloor, count) {
    const spikeWidth = 14;
    const spikeHeight = 20;
    ctx.fillStyle = "rgba(255, 42, 109, 0.25)";
    ctx.strokeStyle = "#ff2a6d";
    ctx.lineWidth = 1.6;

    for (let i = 0; i < count; i++) {
      const x = startX + i * spikeWidth;
      const tipY = onFloor ? railY - spikeHeight : railY + spikeHeight;
      ctx.beginPath();
      ctx.moveTo(x, railY);
      ctx.lineTo(x + spikeWidth * .5, tipY);
      ctx.lineTo(x + spikeWidth, railY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawPreview() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) {
      requestAnimationFrame(drawPreview);
      return;
    }

    ctx.clearRect(0, 0, width, height);
    if (!reduceMotion) scroll += hovered ? 3.2 : 1.7;

    const topRail = 34;
    const bottomRail = height - 14;
    const midY = (topRail + bottomRail) * .5;
    const amplitude = (bottomRail - topRail) * .34;
    const wave = reduceMotion ? .7 : Math.sin(scroll * .045);
    const inverted = wave < 0;

    ctx.strokeStyle = "rgba(0, 245, 212, 0.08)";
    ctx.lineWidth = 1;
    const gridOffset = -(scroll % 36);
    for (let x = gridOffset; x < width; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, topRail);
      ctx.lineTo(x, bottomRail);
      ctx.stroke();
    }

    const topColor = inverted ? "#9b5de5" : "#00f5d4";
    const bottomColor = inverted ? "#00f5d4" : "#9b5de5";
    ctx.lineWidth = 2.5;
    ctx.shadowBlur = 8;
    ctx.shadowColor = topColor;
    ctx.strokeStyle = topColor;
    ctx.beginPath();
    ctx.moveTo(0, topRail);
    ctx.lineTo(width, topRail);
    ctx.stroke();
    ctx.shadowColor = bottomColor;
    ctx.strokeStyle = bottomColor;
    ctx.beginPath();
    ctx.moveTo(0, bottomRail);
    ctx.lineTo(width, bottomRail);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const spikeCycle = 240;
    const firstSpike = width - ((scroll * 1.15) % spikeCycle);
    const secondSpike = width - (((scroll * 1.15) + 120) % spikeCycle);
    drawSpikeCluster(firstSpike, bottomRail, true, 3);
    drawSpikeCluster(secondSpike, topRail, false, 2);

    const orbX = width * .28;
    const orbY = midY + wave * amplitude;
    const orbColor = inverted ? "#9b5de5" : "#00f5d4";
    trail.push({ x: orbX, y: orbY, color: orbColor });
    if (trail.length > 14) trail.shift();

    trail.forEach((point, index) => {
      if (!reduceMotion) point.x -= (hovered ? 3.2 : 1.7) * .85;
      const alpha = (index + 1) / trail.length;
      ctx.fillStyle = point.color === "#9b5de5"
        ? `rgba(155, 93, 229, ${alpha * .35})`
        : `rgba(0, 245, 212, ${alpha * .35})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 8 * alpha, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = orbColor;
    ctx.shadowBlur = 16;
    ctx.shadowColor = orbColor;
    ctx.beginPath();
    ctx.arc(orbX, orbY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(orbX, orbY, 4, 0, Math.PI * 2);
    ctx.fill();

    if (!reduceMotion) requestAnimationFrame(drawPreview);
  }

  if (card && !reduceMotion) {
    card.addEventListener("pointerenter", () => { hovered = true; });
    card.addEventListener("pointerleave", () => { hovered = false; });
  }

  window.addEventListener("resize", () => {
    resizePreview();
    if (reduceMotion) drawPreview();
  });
  resizePreview();
  drawPreview();
}

/* ------------------------------------------
   SITE HEADER & FOOTER
   Every page has an empty <div id="site-header"></div> and
   <div id="site-footer"></div> — this fills them in. Changing the
   nav, the footer links, or adding a new game to the footer means
   editing this ONE function, not every page's HTML.
------------------------------------------ */

function renderHeader(activeId) {
  const container = $("site-header");
  if (!container) return;

  const navClass = (id, base) => {
    const classes = [];
    if (base) classes.push(base);
    if (id === activeId) classes.push("active");
    return classes.length ? ` class="${classes.join(" ")}"` : "";
  };

  container.innerHTML = `
    <header class="site-header">
      <div class="container navbar">
        <a href="/index.html" class="brand" aria-label="Crossworld home">
          <img class="brand-logo" src="${SITE_LOGO_SRC}" alt="">
        </a>

        <nav class="nav-links" aria-label="Main navigation">
          <a href="/index.html#games-grid"${navClass("home")}>Games</a>
          <a href="/about.html"${navClass("about")}>About</a>
          <a href="/blog.html"${navClass("blog")}>Blog</a>
        </nav>
      </div>
    </header>
  `;
}

function renderFooter() {
  const container = $("site-footer");
  if (!container) return;

  container.innerHTML = `
    <footer class="site-footer">
      <div class="footer-inner">
        <div class="footer-brand">
          <a class="footer-brand__link" href="/index.html" aria-label="Crossworld home">
            <img class="footer-brand__logo" src="${SITE_LOGO_SRC}" alt="">
          </a>
          <span class="footer-copyright">© 2026 Crossworld</span>
        </div>

        <div class="footer-groups">
          <nav class="footer-group" aria-labelledby="footer-popular-title">
            <h2 class="footer-heading" id="footer-popular-title">Popular</h2>
            <a href="/little_box.html">Little Dot</a>
            <a href="/gravity_shift.html">Gravity Shift</a>
            <a href="/snakesladders-single.html">Snakes &amp; Ladders</a>
            <a href="/crossworld_neon_word_range.html">Neon Word Range</a>
            <a href="/slice.html">Slice</a>
            <a href="/wordsearch.html">Word Search</a>
          </nav>

          <nav class="footer-group" aria-labelledby="footer-about-title">
            <h2 class="footer-heading" id="footer-about-title">Get to know us</h2>
            <a href="/about.html">About</a>
            <a href="/privacy.html">Privacy Policy</a>
            <a href="/blog.html">Blog</a>
          </nav>
        </div>
      </div>
    </footer>
  `;
}

/* ------------------------------------------
   HOME PAGE GAME CARDS
   Builds one card per entry in GAMES and drops them into the given
   container (the Home page's <div id="games-grid">). A new game
   just needs a new entry in GAMES above — this function and the
   Home page's HTML never need to change.
------------------------------------------ */

function renderGameCards(containerId) {
  const container = $(containerId);
  if (!container) return;

  container.innerHTML = GAMES.map(game => {
    // Games with their own hand-built card markup (e.g. Slice).
    if (game.cardHtml) return game.cardHtml;

    // Games with an `image` (e.g. Snakes & Ladders) get an illustrated
    // card; the others get the usual live preview grid.
    if (game.image) {
      return `
    <a href="${game.href}" class="card game-card ${game.cardClass || ""}"
       aria-label="Play ${game.badge}">
      <img class="sl-art" src="${game.image}" alt="${game.badge} artwork"
           width="380" height="370" loading="lazy">
      <h2>${game.heading}</h2>
      <p>${game.description}</p>
      <span class="sl-btn">${game.buttonLabel}</span>
    </a>`;
    }

    return `
    <div class="card game-card">
      <div class="preview-grid ${game.previewClass}" id="${game.previewId}"
           aria-label="Preview of ${game.badge}"></div>

      <span class="badge">${game.badge}</span>
      <h2>${game.heading}</h2>
      <p>${game.description}</p>

      <a href="${game.href}" class="btn btn-primary">
        ${game.buttonLabel}
      </a>
    </div>`;
  }).join("\n");

  GAMES.forEach((game, index) => {
    const card = container.children[index];
    if (card && game.categories) {
      card.dataset.categories = game.categories.join(" ");
    }
    game.renderPreview();
  });
}

function initGameExplorer() {
  const grid = $("games-grid");
  const search = $("game-search");
  const filters = Array.from(document.querySelectorAll("[data-game-filter]"));
  const resultCount = $("game-result-count");
  const emptyState = $("games-empty");
  const resetButton = $("clear-game-filters");
  if (!grid || !search || !filters.length || !resultCount || !emptyState) return;

  const cards = Array.from(grid.children);
  let activeFilter = "all";

  function updateResults() {
    const query = search.value.trim().toLocaleLowerCase();
    let visibleCount = 0;

    cards.forEach(card => {
      const categories = (card.dataset.categories || "").split(/\s+/);
      const matchesFilter = activeFilter === "all" || categories.includes(activeFilter);
      const matchesSearch = card.textContent.toLocaleLowerCase().includes(query);
      card.hidden = !matchesFilter || !matchesSearch;
      if (!card.hidden) visibleCount += 1;
    });

    resultCount.textContent = `${visibleCount} ${visibleCount === 1 ? "game" : "games"} found`;
    emptyState.hidden = visibleCount > 0;
  }

  filters.forEach(button => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.gameFilter || "all";
      filters.forEach(filter => {
        filter.setAttribute("aria-pressed", String(filter === button));
      });
      updateResults();
    });
  });

  search.addEventListener("input", updateResults);
  resetButton?.addEventListener("click", () => {
    search.value = "";
    activeFilter = "all";
    filters.forEach(filter => {
      filter.setAttribute("aria-pressed", String(filter.dataset.gameFilter === "all"));
    });
    updateResults();
    search.focus();
  });

  updateResults();
}
