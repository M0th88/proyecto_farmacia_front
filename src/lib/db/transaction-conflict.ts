/** Prisma puede propagar el conflicto traducido o el error original del adaptador. */
export function isTransactionConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && error.code === "P2034") return true;
  return (
    "name" in error &&
    error.name === "DriverAdapterError" &&
    "cause" in error &&
    !!error.cause &&
    typeof error.cause === "object" &&
    "kind" in error.cause &&
    error.cause.kind === "TransactionWriteConflict"
  );
}
