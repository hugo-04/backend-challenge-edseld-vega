// Con pg, UPDATE/DELETE ... RETURNING devuelve [filas, cantidad] y SELECT/INSERT solo las filas.
export function rows<T = any>(res: unknown): T[] {
  if (Array.isArray(res) && res.length === 2 && Array.isArray(res[0]) && typeof res[1] === 'number') return res[0];
  return Array.isArray(res) ? (res as T[]) : [];
}

export function firstRow<T = any>(res: unknown): T | undefined {
  return rows<T>(res)[0];
}
