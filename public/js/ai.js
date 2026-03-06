(function attachAi(globalObj) {
  const segmentCache = new Map();

  function getSegments(size, winLength) {
    const key = `${size}:${winLength}`;
    if (segmentCache.has(key)) {
      return segmentCache.get(key);
    }

    const segments = [];

    // Horizontal windows.
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col <= size - winLength; col += 1) {
        const segment = [];
        for (let offset = 0; offset < winLength; offset += 1) {
          segment.push(row * size + (col + offset));
        }
        segments.push(segment);
      }
    }

    // Vertical windows.
    for (let col = 0; col < size; col += 1) {
      for (let row = 0; row <= size - winLength; row += 1) {
        const segment = [];
        for (let offset = 0; offset < winLength; offset += 1) {
          segment.push((row + offset) * size + col);
        }
        segments.push(segment);
      }
    }

    // Diagonal down-right windows.
    for (let row = 0; row <= size - winLength; row += 1) {
      for (let col = 0; col <= size - winLength; col += 1) {
        const segment = [];
        for (let offset = 0; offset < winLength; offset += 1) {
          segment.push((row + offset) * size + (col + offset));
        }
        segments.push(segment);
      }
    }

    // Diagonal down-left windows.
    for (let row = 0; row <= size - winLength; row += 1) {
      for (let col = winLength - 1; col < size; col += 1) {
        const segment = [];
        for (let offset = 0; offset < winLength; offset += 1) {
          segment.push((row + offset) * size + (col - offset));
        }
        segments.push(segment);
      }
    }

    segmentCache.set(key, segments);
    return segments;
  }

  function scoreSegment(board, segment, aiSymbol, humanSymbol) {
    let aiCount = 0;
    let humanCount = 0;

    for (let i = 0; i < segment.length; i += 1) {
      const value = board[segment[i]];
      if (value === aiSymbol) aiCount += 1;
      else if (value === humanSymbol) humanCount += 1;
    }

    if (aiCount && humanCount) return 0;
    if (!aiCount && !humanCount) return 1;

    if (aiCount > 0) {
      return 4 ** aiCount;
    }

    return -(4 ** humanCount);
  }

  function heuristicScore(board, size, winLength, aiSymbol, humanSymbol) {
    const segments = getSegments(size, winLength);
    let score = 0;

    for (let i = 0; i < segments.length; i += 1) {
      score += scoreSegment(board, segments[i], aiSymbol, humanSymbol);
    }

    const center = Math.floor((size * size) / 2);
    if (board[center] === aiSymbol) score += 4;
    if (board[center] === humanSymbol) score -= 4;

    return score;
  }

  function getNearbyMoves(board, size) {
    const empties = [];
    const near = new Set();

    for (let i = 0; i < board.length; i += 1) {
      if (!board[i]) {
        empties.push(i);
        continue;
      }

      const row = Math.floor(i / size);
      const col = i % size;

      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const r = row + dr;
          const c = col + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const idx = r * size + c;
          if (!board[idx]) near.add(idx);
        }
      }
    }

    if (near.size === 0) {
      return empties;
    }

    return Array.from(near);
  }

  function isBoardEmpty(board) {
    for (let i = 0; i < board.length; i += 1) {
      if (board[i]) return false;
    }
    return true;
  }

  function tacticalMove(board, size, winLength, aiSymbol, humanSymbol) {
    const moves = globalObj.TTTCore.availableMoves(board);

    for (let i = 0; i < moves.length; i += 1) {
      const idx = moves[i];
      board[idx] = aiSymbol;
      const win = globalObj.TTTCore.evaluateBoard(board, size, winLength);
      board[idx] = null;
      if (win?.winner === aiSymbol) {
        return idx;
      }
    }

    for (let i = 0; i < moves.length; i += 1) {
      const idx = moves[i];
      board[idx] = humanSymbol;
      const win = globalObj.TTTCore.evaluateBoard(board, size, winLength);
      board[idx] = null;
      if (win?.winner === humanSymbol) {
        return idx;
      }
    }

    const center = Math.floor((size * size) / 2);
    if (!board[center]) return center;

    const nearCenter = moves.sort((a, b) => {
      const ar = Math.floor(a / size);
      const ac = a % size;
      const br = Math.floor(b / size);
      const bc = b % size;
      const centerRow = Math.floor(size / 2);
      const centerCol = Math.floor(size / 2);
      const aDist = Math.abs(ar - centerRow) + Math.abs(ac - centerCol);
      const bDist = Math.abs(br - centerRow) + Math.abs(bc - centerCol);
      return aDist - bDist;
    });

    return nearCenter[0] ?? null;
  }

  function minimax({
    board,
    size,
    winLength,
    aiSymbol,
    humanSymbol,
    isMaximizing,
    depth,
    alpha,
    beta,
    maxDepth,
  }) {
    const winnerState = globalObj.TTTCore.evaluateBoard(board, size, winLength);
    if (winnerState?.winner === aiSymbol) {
      return { score: 100000 + depth, move: null };
    }
    if (winnerState?.winner === humanSymbol) {
      return { score: -100000 - depth, move: null };
    }
    if (globalObj.TTTCore.isDraw(board)) {
      return { score: 0, move: null };
    }

    if (depth >= maxDepth) {
      return {
        score: heuristicScore(board, size, winLength, aiSymbol, humanSymbol),
        move: null,
      };
    }

    const candidates = getNearbyMoves(board, size);

    if (isMaximizing) {
      let best = { score: -Infinity, move: candidates[0] ?? null };
      for (let i = 0; i < candidates.length; i += 1) {
        const move = candidates[i];
        if (board[move]) continue;
        board[move] = aiSymbol;
        const next = minimax({
          board,
          size,
          winLength,
          aiSymbol,
          humanSymbol,
          isMaximizing: false,
          depth: depth + 1,
          alpha,
          beta,
          maxDepth,
        });
        board[move] = null;

        if (next.score > best.score) {
          best = { score: next.score, move };
        }

        alpha = Math.max(alpha, next.score);
        if (beta <= alpha) break;
      }

      return best;
    }

    let best = { score: Infinity, move: candidates[0] ?? null };
    for (let i = 0; i < candidates.length; i += 1) {
      const move = candidates[i];
      if (board[move]) continue;
      board[move] = humanSymbol;
      const next = minimax({
        board,
        size,
        winLength,
        aiSymbol,
        humanSymbol,
        isMaximizing: true,
        depth: depth + 1,
        alpha,
        beta,
        maxDepth,
      });
      board[move] = null;

      if (next.score < best.score) {
        best = { score: next.score, move };
      }

      beta = Math.min(beta, next.score);
      if (beta <= alpha) break;
    }

    return best;
  }

  function chooseMove({ board, size, difficulty = 'easy', aiSymbol = 'O', humanSymbol = 'X' }) {
    const winLength = globalObj.TTTCore.getWinLength(size);
    const moves = globalObj.TTTCore.availableMoves(board);

    if (!moves.length) {
      return null;
    }

    if (difficulty === 'easy') {
      return globalObj.TTTCore.randomChoice(moves);
    }

    if (difficulty === 'medium') {
      const tactical = tacticalMove(board, size, winLength, aiSymbol, humanSymbol);
      if (tactical !== null) return tactical;
      return globalObj.TTTCore.randomChoice(moves);
    }

    if (isBoardEmpty(board)) {
      return Math.floor((size * size) / 2);
    }

    const tactical = tacticalMove(board, size, winLength, aiSymbol, humanSymbol);
    if (tactical !== null && Math.random() < 0.3) {
      return tactical;
    }

    const maxDepth = size === 3 ? 9 : size === 5 ? 4 : 3;

    const best = minimax({
      board,
      size,
      winLength,
      aiSymbol,
      humanSymbol,
      isMaximizing: true,
      depth: 0,
      alpha: -Infinity,
      beta: Infinity,
      maxDepth,
    });

    if (best.move !== null && best.move !== undefined) {
      return best.move;
    }

    return tactical ?? globalObj.TTTCore.randomChoice(moves);
  }

  globalObj.TTTAI = {
    chooseMove,
  };
})(window);
