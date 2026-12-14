export function makeCounter(): () => number {
  let count = 0;
  return () => {
    count += 1;
    return count;
  };
}

export function captureWithLet(n: number): Array<() => number> {
  const fns: Array<() => number> = [];
  for (let i = 0; i < n; i++) {
    fns.push(() => i);
  }
  return fns;
}

export function captureWithVar(n: number): Array<() => number> {
  const fns: Array<() => number> = [];
  // biome-ignore lint/correctness/noInnerDeclarations: var がブロックでなく関数全体に属することを見せるための例
  for (var i = 0; i < n; i++) {
    fns.push(() => i);
  }
  return fns;
}

export function captureSharedLet(n: number): Array<() => number> {
  const fns: Array<() => number> = [];
  let i = 0;
  for (; i < n; i++) {
    fns.push(() => i);
  }
  return fns;
}
