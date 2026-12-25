import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiTicket, Workspace } from "@/shared/api/types";
import { usePortalData } from "@/shared/api/data";

let workspace: Workspace;
vi.mock("@/shared/api/client", () => ({ useWorkspace: () => ({ data: workspace }) }));

// Local noon keeps these tests independent of the machine's time zone.
const now = new Date(2026, 11, 15, 12);
const minutes = (value: number) => new Date(now.getTime() + value * 60000).toISOString();
let nextId = 1;
const ticket = (values: Partial<ApiTicket> = {}) =>
  ({
    id: `TK-${nextId++}`,
    title: "Sự cố",
    category: "Khác",
    priority: "Thấp",
    status: "Đang xử lý",
    requester: "An",
    department: "Kế toán",
    assignee_id: "t1",
    assignee: "Bình",
    queue_role: null,
    asset_id: null,
    created_at: minutes(-60),
    updated_at: minutes(-60),
    due_at: minutes(60),
    accepted_at: null,
    resolved_at: null,
    closed_at: null,
    rating: null,
    feedback: "",
    ...values,
  }) as ApiTicket;
const load = (tickets: ApiTicket[], range?: { from: string; to: string }) => {
  workspace = {
    user: { id: "a", role: "admin" },
    tickets,
    users: [],
    departments: [],
    assets: [],
    software: [],
    documents: [],
    notifications: [],
    audits: [],
    events: [],
    serverTime: now.toISOString(),
  } as unknown as Workspace;
  return renderHook(() => usePortalData(range)).result.current;
};

beforeEach(() => {
  nextId = 1;
});

describe("portal statistics", () => {
  it("returns safe values for an empty system", () => {
    const { stats, monthlyTickets } = load([]);
    expect(stats).toMatchObject({ total: 0, sla: 0, response: 0, rating: "—", csat: "—" });
    expect(monthlyTickets).toHaveLength(12);
  });

  it("counts open, unassigned and finished tickets without overlap", () => {
    const { stats } = load([
      ticket({ status: "Mới", assignee_id: null }),
      ticket(),
      ticket({ status: "Đã giải quyết" }),
      ticket({ status: "Đã đóng" }),
      ticket({ status: "Đã thu hồi", assignee_id: null }),
    ]);
    expect(stats).toMatchObject({ total: 5, active: 2, unassigned: 1, solved: 2, closed: 1 });
  });

  it("calculates rating, CSAT, response time and SLA from tickets that have data", () => {
    const { stats } = load([
      ticket({
        status: "Đã đóng",
        rating: 5,
        accepted_at: minutes(-50),
        resolved_at: minutes(-20),
      }),
      ticket({ status: "Đã đóng", rating: 2, accepted_at: minutes(-30), due_at: minutes(-40) }),
      ticket(),
    ]);
    expect(stats).toMatchObject({ ratings: 2, rating: "3.5", csat: "50%", response: 20, sla: 50 });
    expect(stats.duration).toBe(30);
  });

  it("flags tickets with less than 15 minutes left and labels overdue ones", () => {
    const { tickets } = load([
      ticket({ due_at: minutes(14) }),
      ticket({ due_at: minutes(16) }),
      ticket({ due_at: minutes(-5) }),
      ticket({ due_at: minutes(-5), status: "Đã đóng" }),
    ]);
    expect(tickets.map((t) => t.slaRisk)).toEqual([true, false, true, false]);
    expect(tickets[2]!.slaLeft).toBe("Quá hạn 5 phút");
  });
});

// Regression tests for defects 4 and 8 of the 20/12/2026 test report.
describe("Vietnamese calendar", () => {
  it("a date filter uses the Vietnamese calendar day, not the UTC day", () => {
    // 02:00 on 10 December in Vietnam.
    const { tickets } = load([ticket({ created_at: "2026-12-09T19:00:00.000Z" })], {
      from: "2026-12-10",
      to: "2026-12-10",
    });
    expect(tickets).toHaveLength(1);
  });

  it("the 12-month SLA trend ignores the same month of earlier years", () => {
    const accepted = (created: Date, wait: number) =>
      ticket({
        created_at: created.toISOString(),
        accepted_at: new Date(created.getTime() + wait * 60000).toISOString(),
      });
    const { slaTrend } = load([
      accepted(new Date(2026, 11, 14, 12), 10),
      accepted(new Date(2024, 11, 14, 12), 1000),
    ]);
    expect(slaTrend.at(-1)!.phanHoi).toBe(10);
  });
});

describe("Vietnamese calendar helpers", () => {
  it("convert instants to Vietnamese days, months and hours", async () => {
    const { vnDate, vnMonth, vnHour, addDays, addMonths } = await import("@/shared/lib/date");
    expect(vnDate("2026-12-31T17:30:00Z")).toBe("2027-01-01");
    expect(vnMonth("2026-12-31T17:30:00Z")).toBe("2027-01");
    expect(vnHour("2026-12-09T19:00:00Z")).toBe(2);
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01", -11)).toBe("2025-02");
  });
});
