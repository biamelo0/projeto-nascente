class MinHeap {
  private readonly items: Array<{ index: number; elevation: number }> = [];

  get size(): number {
    return this.items.length;
  }

  push(index: number, elevation: number): void {
    this.items.push({ index, elevation });
    this.siftUp(this.items.length - 1);
  }

  pop(): { index: number; elevation: number } | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].elevation <= this.items[i].elevation) break;
      const tmp = this.items[parent];
      this.items[parent] = this.items[i];
      this.items[i] = tmp;
      i = parent;
    }
  }

  private siftDown(idx: number): void {
    let i = idx;
    const n = this.items.length;
    while (true) {
      const left = i * 2 + 1;
      const right = left + 1;
      let smallest = i;
      if (left < n && this.items[left].elevation < this.items[smallest].elevation) {
        smallest = left;
      }
      if (right < n && this.items[right].elevation < this.items[smallest].elevation) {
        smallest = right;
      }
      if (smallest === i) break;
      const tmp = this.items[i];
      this.items[i] = this.items[smallest];
      this.items[smallest] = tmp;
      i = smallest;
    }
  }
}

function despikeSrtmGrid(
  elevation: number[],
  rows: number,
  cols: number,
): Float64Array {
  const out = new Float64Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let weightedSum = 0;
      let weightTotal = 0;
      for (let dr = -1; dr <= 1; dr++) {
        const nr = r + dr;
        if (nr < 0 || nr >= rows) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const nc = c + dc;
          if (nc < 0 || nc >= cols) continue;
          const weight = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
          weightedSum += elevation[nr * cols + nc] * weight;
          weightTotal += weight;
        }
      }
      out[r * cols + c] = weightedSum / weightTotal;
    }
  }
  return out;
}

export function priorityFloodFill(
  elevation: ArrayLike<number>,
  rows: number,
  cols: number,
  epsilonMeters = 0.005,
): number[] {
  const cellCount = rows * cols;
  const filled = new Float64Array(cellCount);
  const visited = new Uint8Array(cellCount);
  const heap = new MinHeap();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      filled[idx] = elevation[idx];
      const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      if (isEdge) {
        visited[idx] = 1;
        heap.push(idx, filled[idx]);
      }
    }
  }

  const drs = [-1, 1, 0, 0];
  const dcs = [0, 0, -1, 1];

  while (heap.size > 0) {
    const current = heap.pop()!;
    const r = Math.floor(current.index / cols);
    const c = current.index % cols;

    for (let k = 0; k < 4; k++) {
      const nr = r + drs[k];
      const nc = c + dcs[k];
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const nIdx = nr * cols + nc;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;

      const minAllowed = current.elevation + epsilonMeters;
      if (filled[nIdx] < minAllowed) {
        filled[nIdx] = minAllowed;
      }
      heap.push(nIdx, filled[nIdx]);
    }
  }

  return Array.from(filled, (v) => Number(v.toFixed(3)));
}

export function conditionRealDemForHydrology(
  rawElevationMeters: number[],
  rows: number,
  cols: number,
  riverCellIndices: number[] = [],
): number[] {
  const smoothed = despikeSrtmGrid(rawElevationMeters, rows, cols);

  if (riverCellIndices.length > 0) {
    const riverSet = new Set(riverCellIndices);
    for (const idx of riverSet) {
      if (idx >= 0 && idx < smoothed.length) {
        smoothed[idx] -= 1.25;
      }
    }

    const drs = [-1, 1, 0, 0];
    const dcs = [0, 0, -1, 1];
    for (const idx of riverSet) {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      for (let k = 0; k < 4; k++) {
        const nr = r + drs[k];
        const nc = c + dcs[k];
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const nIdx = nr * cols + nc;
        if (!riverSet.has(nIdx)) {
          smoothed[nIdx] -= 0.35;
        }
      }
    }
  }

  return priorityFloodFill(smoothed, rows, cols, 0.005);
}
