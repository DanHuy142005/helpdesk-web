import { describe, expect, it } from "vitest";
import type { ApiTicket } from "@/shared/api/types";
import { isOverdue, isResolvedLate } from "@/shared/components/TicketSla";
import {
  isFinalTicketStatus,
  isOpenTicketStatus,
  priorityTone,
  statusTone,
  type TicketStatus,
} from "@/shared/lib/ticket";

const ticket = (values: Partial<ApiTicket>) =>
  ({
    status: "Đang xử lý",
    due_at: "2026-12-10T10:00:00Z",
    resolved_at: null,
    ...values,
  }) as ApiTicket;

describe("ticket status rules", () => {
  it.each<[TicketStatus, boolean, boolean]>([
    ["Mới", true, false],
    ["Đang xử lý", true, false],
    ["Chờ phản hồi", true, false],
    ["Đã chuyển", true, false],
    ["Đã giải quyết", false, false],
    ["Đã đóng", false, true],
    ["Đã thu hồi", false, true],
  ])("%s: open=%s final=%s", (status, open, final) => {
    expect(isOpenTicketStatus(status)).toBe(open);
    expect(isFinalTicketStatus(status)).toBe(final);
    expect(statusTone[status]).toBeTruthy();
  });

  it("makes the most urgent priority stand out", () => {
    expect(priorityTone["Khẩn cấp"]).toBe("danger");
  });
});

describe("SLA deadline", () => {
  it("is overdue only after the deadline, not exactly on it", () => {
    expect(isOverdue(ticket({}), "2026-12-10T10:00:00.000Z")).toBe(false);
    expect(isOverdue(ticket({}), "2026-12-10T10:00:00.001Z")).toBe(true);
  });

  it("does not report finished or withdrawn tickets as overdue", () => {
    for (const status of ["Đã giải quyết", "Đã đóng", "Đã thu hồi"] as const)
      expect(isOverdue(ticket({ status }), "2027-01-01T00:00:00Z")).toBe(false);
  });

  it("compares the resolution time with the deadline", () => {
    expect(isResolvedLate(ticket({ resolved_at: "2026-12-10T09:59:00Z" }))).toBe(false);
    expect(isResolvedLate(ticket({ resolved_at: "2026-12-10T10:01:00Z" }))).toBe(true);
    expect(isResolvedLate(ticket({}))).toBe(false);
  });
});
