// The model supplies scalar arithmetic, never executable JavaScript. Resolve
// every identifier once at compilation, before entering the integration loop.
export type State = number[]; // [x,y,vx,vy] per body
export type ScalarFn = (t: number, state: State) => number;
const functions: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
};
export function compileScalar(source: string | number, ids: string[]): ScalarFn {
  if (typeof source === 'number') return () => source;
  const tokens =
    source.match(
      /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*(?:\.[a-z]+)?|[^\s]/g,
    ) ?? [];
  let pos = 0;
  const fail = (): never => {
    throw Error('无法读取物理表达式 ' + source);
  };
  function expression(precedence: number): ScalarFn {
    const token = tokens[pos++];
    let left: ScalarFn;
    if (token === '-' || token === '+') {
      const sub = expression(3);
      left = token === '-' ? (t, s) => -sub(t, s) : sub;
    } else if (token === '(') {
      left = expression(0);
      if (tokens[pos++] !== ')') fail();
    } else if (token === 't') left = (t) => t;
    else if (token === 'pi') left = () => Math.PI;
    else if (Object.hasOwn(functions, token)) {
      if (tokens[pos++] !== '(') fail();
      const arg = expression(0);
      if (tokens[pos++] !== ')') fail();
      left = (t, s) => functions[token](arg(t, s));
    } else if (token && Number.isFinite(Number(token))) {
      const value = Number(token);
      left = () => value;
    } else {
      const [id, prop] = (token ?? '').split('.');
      const field = ['x', 'y', 'vx', 'vy'].indexOf(prop);
      const body = ids.indexOf(id);
      if (field < 0 || body < 0) fail();
      const index = 4 * body + field;
      left = (_, s) => s[index];
    }
    for (;;) {
      const op = tokens[pos],
        level = op === '+' || op === '-' ? 1 : op === '*' || op === '/' ? 2 : op === '^' ? 4 : 0;
      if (level === 0 || level < precedence) return left;
      pos++;
      const right = expression(op === '^' ? level : level + 1),
        a = left;
      switch (op) {
        case '+':
          left = (t, s) => a(t, s) + right(t, s);
          break;
        case '-':
          left = (t, s) => a(t, s) - right(t, s);
          break;
        case '*':
          left = (t, s) => a(t, s) * right(t, s);
          break;
        case '/':
          left = (t, s) => a(t, s) / right(t, s);
          break;
        default:
          left = (t, s) => a(t, s) ** right(t, s);
      }
    }
  }
  const evaluate = expression(0);
  if (pos !== tokens.length) fail();
  return evaluate;
}
