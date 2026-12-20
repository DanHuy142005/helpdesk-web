import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataTable, type Column } from "@/shared/components/DataTable";

interface Row {
  id: string;
  name: string;
}
const rows: Row[] = Array.from({ length: 23 }, (_, i) => ({
  id: `${i + 1}`,
  name: `Máy in ${i + 1}`,
}));
const columns: Column<Row>[] = [{ key: "name", header: "Tên", cell: (row) => row.name }];
const onRowClick = vi.fn();
const show = (data = rows) =>
  render(
    <DataTable
      columns={columns}
      rows={data}
      getRowKey={(row) => row.id}
      searchText={(row) => row.name}
      onRowClick={onRowClick}
    />,
  );
const names = () => screen.getAllByRole("cell").map((cell) => cell.textContent);

afterEach(() => {
  cleanup();
  onRowClick.mockClear();
});

describe("DataTable", () => {
  it("shows 10 rows a page and the remainder on the last page", () => {
    show();
    expect(names()).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(names()).toEqual(["Máy in 21", "Máy in 22", "Máy in 23"]);
    expect(screen.getByText(/21–23 \/ 23/)).toBeInTheDocument();
  });

  it("searches all pages without case sensitivity and returns to page one", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  MÁY IN 21 " } });
    expect(names()).toEqual(["Máy in 21"]);
  });

  it("falls back to the last existing page when rows are removed", () => {
    const view = show();
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    view.rerender(
      <DataTable columns={columns} rows={rows.slice(0, 12)} getRowKey={(row) => row.id} />,
    );
    expect(names()).toEqual(["Máy in 11", "Máy in 12"]);
  });

  it("explains an empty result", () => {
    show([]);
    expect(screen.getByText("Không tìm thấy dữ liệu phù hợp.")).toBeInTheDocument();
  });

  it("opens a row by mouse and by keyboard", () => {
    show();
    const row = screen.getByRole("row", { name: "Máy in 1" });
    fireEvent.click(row);
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledTimes(2);
    expect(onRowClick).toHaveBeenCalledWith(rows[0]);
  });
});
