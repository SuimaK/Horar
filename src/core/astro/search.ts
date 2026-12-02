/** Поиск моментов событий по таблицам эфемерид: шаг + деление пополам. */

/**
 * Корни непрерывной функции на [t0, t1]. Смена знака учитывается, только если
 * |f| на обоих концах шага меньше maxJump (отсекает разрывы вида ±180°).
 */
export function findRoots(f: (t: number) => number, t0: number, t1: number, step: number, maxJump = Infinity): number[] {
  const roots: number[] = [];
  let a = t0;
  let fa = f(a);
  while (a < t1) {
    const b = Math.min(a + step, t1);
    const fb = f(b);
    if (fa === 0) roots.push(a);
    else if (fa * fb < 0 && Math.abs(fa) < maxJump && Math.abs(fb) < maxJump) roots.push(bisect(f, a, b, fa));
    a = b;
    fa = fb;
  }
  return roots;
}

/** Деление пополам до ~0,1 с. */
export function bisect(f: (t: number) => number, a: number, b: number, fa = f(a)): number {
  for (let i = 0; i < 60 && b - a > 1e-6; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if (fa * fm < 0) b = m;
    else {
      a = m;
      fa = fm;
    }
  }
  return (a + b) / 2;
}
