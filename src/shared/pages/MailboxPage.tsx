import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Copy, Headset, Inbox, Mail, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "../api/client";

interface VirtualMail {
  id: string;
  subject: string;
  body: string;
  created_at: string;
}

/** Public demo inbox: OTP emails land here when the server runs with VIRTUAL_MAILBOX=on. */
export function MailboxPage() {
  const [input, setInput] = useState(""),
    [address, setAddress] = useState("");
  const status = useQuery({
    queryKey: ["mailbox-status"],
    queryFn: () => api<{ enabled: boolean }>("/mailbox/status"),
    enabled: typeof window !== "undefined",
    retry: false,
  });
  const mailbox = useQuery({
    queryKey: ["mailbox", address],
    queryFn: ({ signal }) =>
      api<{ mails: VirtualMail[] }>("/mailbox?address=" + encodeURIComponent(address), {
        signal,
      }),
    enabled: !!address && !!status.data?.enabled,
    refetchInterval: 5000,
    retry: false,
  });
  const open = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAddress(input.trim().toLowerCase());
  };
  return (
    <main className="portal-admin min-h-dvh px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-brand text-white shadow-glow">
              <Headset className="size-6" />
            </span>
            <div>
              <h1 className="font-display text-xl font-bold">Hộp thư ảo NexDesk</h1>
              <p className="text-xs text-muted-foreground">
                Nhận mã OTP đặt lại mật khẩu khi hệ thống chưa có SMS.
              </p>
            </div>
          </div>
          <a href="/" className="flex items-center gap-1 text-sm font-semibold text-primary">
            <ArrowLeft className="size-4" /> Về đăng nhập
          </a>
        </header>

        {status.isPending ? (
          <p className="text-sm text-muted-foreground">Đang tải…</p>
        ) : !status.data?.enabled ? (
          <section className="card-surface p-6 text-center">
            <Inbox className="mx-auto size-10 text-muted-foreground" />
            <h2 className="mt-3 text-lg font-bold">Hộp thư ảo đang tắt</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Vui lòng liên hệ Admin để đặt lại mật khẩu.
            </p>
          </section>
        ) : (
          <>
            <form onSubmit={open} className="card-surface flex flex-wrap items-end gap-3 p-5">
              <label className="min-w-0 flex-1 space-y-2 text-sm font-semibold">
                Email tài khoản
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="ten@congty.vn"
                  className="field h-12"
                  autoComplete="username"
                />
              </label>
              <Button variant="brand" className="h-12">
                <Mail /> Mở hộp thư
              </Button>
            </form>

            {address && (
              <section className="card-surface p-5" aria-live="polite">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="min-w-0 truncate font-bold">Thư đến · {address}</h2>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void mailbox.refetch()}
                    disabled={mailbox.isFetching}
                  >
                    <RefreshCw className={mailbox.isFetching ? "animate-spin" : ""} /> Tải lại
                  </Button>
                </div>
                {mailbox.error ? (
                  <p role="alert" className="text-sm text-danger">
                    {mailbox.error.message}
                  </p>
                ) : !mailbox.data ? (
                  <p className="text-sm text-muted-foreground">Đang tải thư…</p>
                ) : mailbox.data.mails.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Chưa có thư nào. Hộp thư tự tải lại sau mỗi 5 giây.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {mailbox.data.mails.map((mail, index) => (
                      <MailItem key={mail.id} mail={mail} latest={index === 0} />
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function MailItem({ mail, latest }: { mail: VirtualMail; latest: boolean }) {
  const code = mail.body.match(/\b\d{6}\b/)?.[0];
  return (
    <li className="rounded-xl border border-border/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {mail.subject}
          {latest && (
            <span className="ml-2 rounded-md bg-primary-soft px-1.5 py-0.5 text-[10px] font-bold text-primary">
              Mới nhất
            </span>
          )}
        </p>
        <time className="text-xs text-muted-foreground" dateTime={mail.created_at}>
          {new Date(mail.created_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
        </time>
      </div>
      {code && (
        <div className="mt-3 flex items-center gap-3">
          <span className="rounded-xl bg-surface px-4 py-2 font-mono text-2xl font-bold tracking-[0.3em]">
            {code}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void navigator.clipboard
                ?.writeText(code)
                .then(() => toast.success("Đã sao chép mã OTP."))
            }
          >
            <Copy /> Sao chép
          </Button>
        </div>
      )}
      <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{mail.body}</p>
    </li>
  );
}
