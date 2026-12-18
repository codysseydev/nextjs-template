// The checked array index for tests (TYPES-016): `noUncheckedIndexedAccess` types `items[0]` as possibly undefined,
// so a test reads through this and fails with a clear message when the item is missing.
export function at<T>(items: readonly T[], index: number): T {
  const item = items.at(index);
  if (item === undefined) {
    throw new Error(`Expected an item at index ${index}, but the list has ${items.length}.`);
  }
  return item;
}
