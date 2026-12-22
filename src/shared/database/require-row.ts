export function requireRow<T>(row: T | null | undefined, message: string): T {
  if (!row) {
    throw new Error(message);
  }

  return row;
}
