export type DataTableDensity = "comfortable" | "compact";

export interface DataTableProps {
  density?: DataTableDensity;
  loading?: boolean;
  emptyMessage?: string;
  rows: Array<Record<string, string>>;
}

// Intentional drift for demo: Web-only component missing from DESIGN.md.
export function DataTable({
  density = "comfortable",
  loading = false,
  emptyMessage = "No records found",
  rows,
}: DataTableProps) {
  if (loading) {
    return <div aria-busy="true">Loading table...</div>;
  }
  if (!rows.length) {
    return <div role="status">{emptyMessage}</div>;
  }
  return (
    <table data-density={density} aria-label="Data table">
      <tbody>
        {rows.map((row, idx) => (
          <tr key={idx}>
            {Object.values(row).map((cell, cIdx) => (
              <td key={cIdx}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
