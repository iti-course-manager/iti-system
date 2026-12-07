/**
 * Excel export (no external dependency). Emits SpreadsheetML 2003 XML
 * (`.xls`), which Microsoft Excel + LibreOffice open natively. "Export any
 * list to Excel": call buildSpreadsheetML(headers, rows, sheetName); ship
 * the string with Content-Type application/vnd.ms-excel or download as .xls.
 */

export function escapeXml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function toExcelFilename(name: string): string {
  const base = String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\\/]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_.]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "export"}.xls`;
}

function safeSheetName(name: string): string {
  const cleaned = String(name ?? "")
    .replace(/[[\]:*?/\\]/g, " ")
    .trim()
    .slice(0, 31);
  return cleaned === "" ? "Sheet1" : cleaned;
}

function cell(type: "String" | "Number", value: unknown): string {
  return `<Cell><Data ss:Type="${type}">${escapeXml(value)}</Data></Cell>`;
}

export function buildSpreadsheetML(headers: string[], rows: unknown[][], sheetName = "Sheet1"): string {
  const headerRow = `<Row>${headers.map((h) => cell("String", h)).join("")}</Row>`;
  const body = rows
    .map((row) => {
      const cells = (row ?? []).map((value) => {
        if (value === null || value === undefined || value === "") return cell("String", "");
        if (typeof value === "number" && Number.isFinite(value)) return cell("Number", value);
        if (typeof value === "boolean") return cell("String", value ? "true" : "false");
        const text = String(value);
        const n = Number(text);
        return text.trim() !== "" && Number.isFinite(n) ? cell("Number", n) : cell("String", text);
      });
      return `<Row>${cells.join("")}</Row>`;
    })
    .join("");
  return `<?xml version="1.0"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${escapeXml(safeSheetName(sheetName))}">
    <Table>
      ${headerRow}
      ${body}
    </Table>
  </Worksheet>
</Workbook>`;
}
