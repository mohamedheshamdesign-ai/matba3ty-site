export function appendUniqueByKey<T extends { key: string }>(current: readonly T[], additions: readonly T[]): T[] {
  const known = new Set(current.map(item => item.key));
  const unique = additions.filter(item => {
    if (known.has(item.key)) return false;
    known.add(item.key);
    return true;
  });
  return [...current, ...unique];
}
