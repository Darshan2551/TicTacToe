(function attachCore(globalObj) {
  const VALID_GRID_SIZES = [3, 5, 7];
  const WIN_LENGTH_BY_SIZE = {
    3: 3,
    5: 4,
    7: 5,
  };

  function normalizeGridSize(size) {
    const parsed = Number(size);
    return VALID_GRID_SIZES.includes(parsed) ? parsed : 3;
  }

  function getWinLength(size) {
    return WIN_LENGTH_BY_SIZE[normalizeGridSize(size)] || size;
  }

  function createBoard(size) {
    const s = normalizeGridSize(size);
    return new Array(s * s).fill(null);
  }

  function availableMoves(board) {
    const out = [];
    for (let i = 0; i < board.length; i += 1) {
      if (!board[i]) out.push(i);
    }
    return out;
  }

  function isDraw(board) {
    for (let i = 0; i < board.length; i += 1) {
      if (!board[i]) return false;
    }
    return true;
  }

  function getRun(board, size, row, col, dRow, dCol, symbol) {
    const inBounds = (r, c) => r >= 0 && r < size && c >= 0 && c < size;
    const run = [];

    let r = row;
    let c = col;
    while (inBounds(r - dRow, c - dCol) && board[(r - dRow) * size + (c - dCol)] === symbol) {
      r -= dRow;
      c -= dCol;
    }

    while (inBounds(r, c) && board[r * size + c] === symbol) {
      run.push(r * size + c);
      r += dRow;
      c += dCol;
    }

    return run;
  }

  function checkWinnerFromMove(board, size, winLength, moveIndex) {
    const symbol = board[moveIndex];
    if (!symbol) return null;

    const row = Math.floor(moveIndex / size);
    const col = moveIndex % size;
    const directions = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ];

    for (let i = 0; i < directions.length; i += 1) {
      const [dRow, dCol] = directions[i];
      const run = getRun(board, size, row, col, dRow, dCol, symbol);
      if (run.length >= winLength) {
        const movePos = run.indexOf(moveIndex);
        const start = Math.max(0, Math.min(movePos, run.length - winLength));
        return {
          winner: symbol,
          winLine: run.slice(start, start + winLength),
        };
      }
    }

    return null;
  }

  function evaluateBoard(board, size, winLength) {
    for (let i = 0; i < board.length; i += 1) {
      if (!board[i]) continue;
      const win = checkWinnerFromMove(board, size, winLength, i);
      if (win) return win;
    }

    return null;
  }

  function indexToCoord(index, size) {
    return {
      row: Math.floor(index / size),
      col: index % size,
    };
  }

  function coordToIndex(row, col, size) {
    return row * size + col;
  }

  function randomChoice(items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    return items[Math.floor(Math.random() * items.length)];
  }

  globalObj.TTTCore = {
    VALID_GRID_SIZES,
    normalizeGridSize,
    getWinLength,
    createBoard,
    availableMoves,
    isDraw,
    evaluateBoard,
    checkWinnerFromMove,
    indexToCoord,
    coordToIndex,
    randomChoice,
  };
})(window);
