import { ListFilter } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "./Field";

export interface ListFilterDefinition<T> {
  label: string;
  value: (row: T) => string;
}

export function useListFilters<T>(rows: T[], filters: ListFilterDefinition<T>[] = []) {
  const [values, setValues] = useState<Record<string, string>>({});
  const active = filters.filter(({ label }) => values[label]);
  const filtered = active.length
    ? rows.filter((row) => active.every(({ label, value }) => value(row) === values[label]))
    : rows;

  return {
    rows: filtered,
    values,
    control: !!filters.length && (
      <details className="rounded-xl border border-border bg-surface/50 px-3">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-semibold marker:content-none [&::-webkit-details-marker]:hidden">
          <ListFilter className="size-4" aria-hidden="true" />
          Bộ lọc
          {active.length > 0 && (
            <span className="rounded-full bg-primary-soft px-2 text-xs text-primary">
              {active.length}
            </span>
          )}
        </summary>
        <div className="flex flex-wrap items-end gap-3 border-t border-border py-3">
          {filters.map(({ label, value }) => {
            const selected = values[label] ?? "";
            const options = [...new Set([...rows.map(value), selected])]
              .filter(Boolean)
              .sort((a, b) => a.localeCompare(b, "vi"));
            return (
              <Field key={label} label={label}>
                <select
                  className="field min-w-36 pr-8"
                  value={selected}
                  onChange={(event) => setValues({ ...values, [label]: event.target.value })}
                >
                  <option value="">Tất cả</option>
                  {options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </Field>
            );
          })}
          {active.length > 0 && (
            <Button type="button" variant="ghost" onClick={() => setValues({})}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      </details>
    ),
  };
}
