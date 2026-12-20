import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, login } from "@/shared/api/client";

const respond = (status: number, body: unknown) =>
  vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
const failure = (path = "/tickets") =>
  api(path).then(
    () => Promise.reject(new Error("expected a failure")),
    (error: ApiError) => error,
  );

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("sends the tab id always and the CSRF token only on writes", async () => {
    const fetch = respond(200, { user: {}, csrfToken: "csrf-1" });
    vi.stubGlobal("fetch", fetch);
    await login("a@b.vn", "1234567");
    await api("/tickets");
    await api("/tickets", { method: "POST", body: "{}" });
    const headers = fetch.mock.calls.map(([, init]) => init.headers as Headers);
    expect(headers.every((h) => /^[a-f0-9-]{36}$/.test(h.get("X-Nexdesk-Tab") || ""))).toBe(true);
    expect(headers[1]!.has("X-CSRF-Token")).toBe(false);
    expect(headers[2]!.get("X-CSRF-Token")).toBe("csrf-1");
    expect(headers[2]!.get("Content-Type")).toBe("application/json");
  });

  it("lets the browser set the multipart boundary for uploads", async () => {
    const fetch = respond(201, {});
    vi.stubGlobal("fetch", fetch);
    await api("/tickets", { method: "POST", body: new FormData() });
    expect((fetch.mock.calls[0]![1].headers as Headers).has("Content-Type")).toBe(false);
  });

  it("keeps the server message and drops malformed field errors", async () => {
    const fields = [{ field: "phone", message: "Sai số" }, { field: 1 }, null];
    vi.stubGlobal("fetch", respond(400, { error: "Dữ liệu không hợp lệ.", fields }));
    const error = await failure();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: "Dữ liệu không hợp lệ." });
    expect(error.fields).toEqual([fields[0]]);
  });

  it("shows a readable message when a proxy returns HTML", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>502</html>", { status: 502 })),
    );
    expect((await failure()).message).toBe("Không kết nối được máy chủ.");
  });

  it("announces an expired session, but not a failed login", async () => {
    const expired = vi.fn();
    window.addEventListener("nexdesk:unauthorized", expired);
    vi.stubGlobal("fetch", respond(401, { error: "Hết hạn" }));
    await failure("/auth/login");
    expect(expired).not.toHaveBeenCalled();
    await failure("/workspace");
    expect(expired).toHaveBeenCalledOnce();
    window.removeEventListener("nexdesk:unauthorized", expired);
  });
});
