import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  useWrite,
} from "@/shared";

const columns = {
  code: "Mã nhân viên",
  name: "Họ tên",
  email: "Email",
  phone: "Số điện thoại",
  role: "Vai trò",
  department_id: "Mã phòng ban",
  group_id: "Nhóm chuyên môn",
  position: "Chức vụ",
  password: "Mật khẩu",
};

// The sheet names a group by its Vietnamese name; the API stores its id.
const groupIds: Record<string, string> = {
  mạng: "mang",
  mang: "mang",
  "phần cứng": "phan-cung",
  "phan cung": "phan-cung",
  "phan-cung": "phan-cung",
  "phần mềm": "phan-mem",
  "phan mem": "phan-mem",
  "phan-mem": "phan-mem",
};
const groupId = (value: string) => {
  const key = value.trim().toLowerCase();
  return key ? groupIds[key] || key : null;
};

async function readEmployees(file: File) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Hãy chọn tệp Excel định dạng .xlsx.");
  if (file.size > 2 * 1024 * 1024) throw new Error("Tệp Excel vượt quá 2 MB.");
  const { readSheet } = await import("read-excel-file/browser");
  const sheet = await readSheet(file, 1, { trim: false, parseNumber: (value) => value }).catch(
    () => {
      throw new Error("Không đọc được tệp Excel. Hãy kiểm tra tệp hoặc tải lại tệp mẫu.");
    },
  );
  const [header = [], ...data] = sheet;
  const headers = header.map((cell) =>
    String(cell ?? "")
      .trim()
      .normalize("NFC")
      .toLowerCase(),
  );
  const required = [columns.code, columns.name, columns.email, columns.password];
  for (const label of Object.values(columns)) {
    const matches = headers.filter((header) => header === label.toLowerCase()).length;
    if (!matches && required.includes(label))
      throw new Error(`Thiếu cột “${label}” ở dòng đầu tiên.`);
    if (matches > 1) throw new Error(`Cột “${label}” xuất hiện nhiều lần.`);
  }
  const indices = Object.fromEntries(
    Object.entries(columns).map(([key, label]) => [key, headers.indexOf(label.toLowerCase())]),
  ) as Record<keyof typeof columns, number>;

  const rows = data.flatMap((cells, index) => {
    if (cells.every((cell) => cell === null || (typeof cell === "string" && !cell.trim())))
      return [];
    const row = index + 2;
    const value = (key: keyof typeof columns) => {
      const cell = cells[indices[key]];
      if (cell == null) return "";
      if (typeof cell !== "string")
        throw new Error(`Dòng ${row}: cột “${columns[key]}” cần ở dạng văn bản.`);
      return key === "password" ? cell : cell.trim();
    };
    return [
      {
        row,
        employee: {
          code: value("code"),
          name: value("name"),
          email: value("email"),
          phone: value("phone"),
          role:
            value("role")
              .toLowerCase()
              .replace(/^end user$/, "end-user") || "end-user",
          department_id: value("department_id") || null,
          group_id: groupId(value("group_id")),
          position: value("position"),
          password: value("password"),
          active: true,
        },
      },
    ];
  });
  if (!rows.length) throw new Error("Tệp chưa có dữ liệu nhân viên.");
  if (rows.length > 50) throw new Error("Mỗi lần nhập tối đa 50 nhân viên.");
  return rows;
}

export function EmployeeImport() {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const write = useWrite();

  function changeOpen(value: boolean) {
    setFile(null);
    setError("");
    setOpen(value);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) changeOpen(value);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileSpreadsheet /> Nhập Excel
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] rounded-card">
        <DialogHeader>
          <DialogTitle>Nhập nhân viên từ Excel</DialogTitle>
          <DialogDescription>
            Điền trang tính đầu tiên theo mẫu .xlsx, tối đa 50 nhân viên. Mã nhân viên, họ tên,
            email và mật khẩu từ 7 ký tự là bắt buộc.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            Dùng mã phòng ban có sẵn. Vai trò để trống sẽ mặc định là End User. Các vai trò hợp lệ
            gồm Admin, Helpdesk, Supervisor, Technician và End User. Technician và Supervisor cần
            cột Nhóm chuyên môn: Mạng, Phần cứng hoặc Phần mềm.
          </p>
          <Button variant="link" className="h-auto px-0" asChild>
            <a href="/mau-nhap-nhan-vien.xlsx" download>
              <Download /> Tải tệp Excel mẫu
            </a>
          </Button>
        </div>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!file || pending) return;
            setPending(true);
            setError("");
            try {
              const rows = await readEmployees(file);
              const { count } = await write<{ count: number }>("/users/import", { rows });
              toast.success(`Đã thêm ${count} nhân viên.`);
              changeOpen(false);
            } catch (failure) {
              setError(
                failure instanceof Error ? failure.message : "Không thể nhập danh sách nhân viên.",
              );
            } finally {
              setPending(false);
            }
          }}
        >
          <Field label="Tệp Excel">
            <input
              className="field h-auto py-2"
              type="file"
              accept=".xlsx"
              required
              disabled={pending}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError("");
              }}
            />
          </Field>
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => changeOpen(false)}
            >
              Quay lại
            </Button>
            <Button type="submit" variant="brand" disabled={!file || pending}>
              {pending ? "Đang nhập…" : "Nhập danh sách"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
