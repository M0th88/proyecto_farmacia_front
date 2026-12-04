import styles from "./data-table.module.css";
import { Skeleton } from "./ui/skeleton";

export function TableSkeleton({
  headers,
  rows = 10,
}: {
  headers: readonly string[];
  rows?: number;
}) {
  return (
    <div
      className={styles.skeletonWrap}
      role="status"
      aria-label="Cargando tabla"
    >
      <table className={styles.skeletonTable} aria-hidden="true">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, index) => (
            <tr key={`skeleton-${index}`}>
              {headers.map((header) => (
                <td key={header}>
                  <Skeleton />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
