import { ListFilter } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Field } from "./Field";

export interface ListFilterDefinition<T> {
  label: string;
  value: (row: T) => string;
}

export interface ExtraListFilters {
  control: ReactNode;
  count: number;
  clear: () => void;
}

export function useListFilters<T>(
  rows: T[],
  filters: ListFilterDefinition<T>[] = [],
  extra?: ExtraListFilters,
  compactToolbar?: ReactNode,
) {
  const [values, setValues] = useState<Record<string, string>>({});
  const active = filters.filter(({ label }) => values[label]);
  const count = active.length + (extra?.count ?? 0);
  const filtered = active.length
    ? rows.filter((row) => active.every(({ label, value }) => value(row) === values[label]))
    : rows;

  return {
    rows: filtered,
    values,
    control: (filters.length > 0 || !!extra || !!compactToolbar) && (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={filters.length || extra ? "h-10 shrink-0" : "h-10 shrink-0 xl:hidden"}
          >
            <ListFilter aria-hidden="true" /> Bộ lọc
            {count > 0 && (
              <span className="rounded-full bg-primary-soft px-2 text-xs text-primary">
                {count}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label="Bộ lọc danh sách"
          className="grid max-h-[var(--radix-popover-content-available-height)] w-[min(25rem,calc(100vw-2rem))] grid-cols-2 items-end gap-3 overflow-y-auto"
          collisionPadding={12}
        >
          {compactToolbar && <div className="col-span-2 xl:hidden">{compactToolbar}</div>}
          {filters.map(({ label, value }) => {
            const selected = values[label] ?? "";
            const options = [...new Set([...rows.map(value), selected])]
              .filter(Boolean)
              .sort((a, b) => a.localeCompare(b, "vi"));
            return (
              <Field key={label} label={label}>
                <select
                  className="field pr-8"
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
          {extra?.control}
          {count > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="col-span-2 justify-self-end"
              onClick={() => {
                setValues({});
                extra?.clear();
              }}
            >
              Xóa bộ lọc
            </Button>
          )}
        </PopoverContent>
      </Popover>
    ),
  };
}
