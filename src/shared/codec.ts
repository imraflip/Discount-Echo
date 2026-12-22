/**
 * Money is bigint, and JSON has no bigint. Everything sent between the screens and the
 * server goes through these two functions, which carry each bigint as { $big: "123" }.
 */
export function encode(value: unknown): unknown {
  if (typeof value === 'bigint') return { $big: value.toString() };
  if (Array.isArray(value)) return value.map(encode);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encode(v)]));
  }
  return value;
}

export function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value !== null && typeof value === 'object') {
    const big = (value as { $big?: unknown }).$big;
    if (typeof big === 'string' && /^-?\d{1,40}$/.test(big)) return BigInt(big);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  }
  return value;
}
