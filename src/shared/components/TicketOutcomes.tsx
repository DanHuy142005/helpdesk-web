import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Hourglass, Play, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { useActions } from "../api/Actions";
import { api, useWorkspace, useWrite } from "../api/client";
import type { ApiTicket, ApiUser } from "../api/types";
import { Field } from "./Field";
import { AutoCloseNotice } from "./TicketSla";

export function TicketLifecycleAction({
  ticket,
  action,
  compact = false,
}: {
  ticket: ApiTicket;
  action: "withdraw" | "delete";
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const write = useWrite();
  const actions = useActions();
  const deleting = action === "delete";
  const label = deleting ? "Xóa Ticket" : "Thu hồi Ticket";
  return (
    <>
      <Button
        type="button"
        variant={compact ? "ghost" : deleting ? "destructive" : "outline"}
        size={compact ? "icon" : "default"}
        aria-label={compact ? `${label} ${ticket.id}` : undefined}
        title={compact ? label : undefined}
        className={compact && deleting ? "text-danger" : undefined}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {deleting ? <Trash2 /> : <Undo2 />} {!compact && label}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value);
        }}
      >
        <AlertDialogContent
          className="w-[calc(100%-2rem)] rounded-[20px]"
          onClick={(event) => event.stopPropagation()}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {label} {ticket.id}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? "Ticket, hội thoại và tệp đính kèm sẽ bị xóa vĩnh viễn. Nhật ký quản trị sẽ ghi lại thao tác xóa."
                : "Yêu cầu sẽ rời hàng đợi phân công và vẫn xuất hiện trong lịch sử của bạn với trạng thái Đã thu hồi."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Quay lại</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={async (event) => {
                event.preventDefault();
                setPending(true);
                const path = `/tickets/${encodeURIComponent(ticket.id)}`;
                try {
                  if (deleting) await write(path, { version: ticket.version }, "DELETE");
                  else await write(`${path}/actions`, { action, version: ticket.version });
                  setOpen(false);
                  actions.notify(
                    deleting ? "Đã xóa Ticket" : "Đã thu hồi Ticket",
                    `Yêu cầu ${ticket.id} đã được ${deleting ? "xóa" : "thu hồi"}.`,
                  );
                } catch {
                  // useWrite already shows the error; keep the form open for a retry.
                } finally {
                  setPending(false);
                }
              }}
            >
              {pending ? "Đang xử lý…" : deleting ? "Xóa vĩnh viễn" : "Xác nhận thu hồi"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Pause a ticket while waiting for the End User, or take it up again. */
export function WaitTicketButton({ ticket }: { ticket: ApiTicket }) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(""),
    [pending, setPending] = useState(false);
  const write = useWrite(),
    actions = useActions();
  const send = async (action: "wait" | "resume") => {
    setPending(true);
    try {
      await write(`/tickets/${ticket.id}/actions`, {
        action,
        version: ticket.version,
        ...(action === "wait" ? { note: reason } : {}),
      });
      setOpen(false);
      setReason("");
      actions.notify(
        action === "wait" ? "Đã chuyển sang Chờ phản hồi" : "Đã tiếp tục xử lý",
        action === "wait"
          ? "Ticket tự chuyển lại Đang xử lý khi End User trả lời."
          : "Ticket đã trở lại trạng thái Đang xử lý.",
      );
    } catch {
      // useWrite already shows the error; keep the form open for a retry.
    } finally {
      setPending(false);
    }
  };
  if (ticket.status === "Chờ phản hồi")
    return (
      <Button type="button" variant="outline" disabled={pending} onClick={() => send("resume")}>
        <Play /> {pending ? "Đang lưu…" : "Tiếp tục xử lý"}
      </Button>
    );
  if (ticket.status !== "Đang xử lý") return null;
  return (
    <>
      <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(true)}>
        <Hourglass /> Chờ phản hồi
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value);
        }}
      >
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-[20px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Chuyển Ticket sang Chờ phản hồi?</AlertDialogTitle>
            <AlertDialogDescription>
              Dùng khi cần End User cung cấp thêm thông tin. Khi End User trả lời trong hội thoại,
              Ticket tự trở lại Đang xử lý.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field label="Cần End User phản hồi điều gì?">
            <textarea
              aria-label="Lý do chờ phản hồi"
              className="field h-auto py-3"
              rows={3}
              minLength={5}
              maxLength={10000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="VD: Cần ảnh chụp thông báo lỗi…"
              disabled={pending}
            />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Quay lại</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || reason.trim().length < 5}
              onClick={(event) => {
                event.preventDefault();
                void send("wait");
              }}
            >
              {pending ? "Đang lưu…" : "Chờ phản hồi"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function ResolveTicketButton({ ticket }: { ticket: ApiTicket }) {
  const [open, setOpen] = useState(false),
    [solution, setSolution] = useState(""),
    [pending, setPending] = useState(false);
  const write = useWrite(),
    actions = useActions();
  const available = ["Đang xử lý", "Chờ phản hồi"].includes(ticket.status);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={!available || pending}
        onClick={() => setOpen(true)}
      >
        <CheckCircle2 />
        {ticket.status === "Đã giải quyết" ? "Chờ End User xác nhận" : "Đã giải quyết xong"}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value);
        }}
      >
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-[20px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Bạn có chắc chắn xác nhận giải quyết xong không?</AlertDialogTitle>
            <AlertDialogDescription>
              Kết quả sẽ được gửi cho End User kiểm tra và xác nhận hoàn thành.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field label="Kết quả xử lý">
            <textarea
              aria-label="Kết quả xử lý"
              className="field h-auto py-3"
              rows={3}
              minLength={10}
              maxLength={10000}
              value={solution}
              onChange={(event) => setSolution(event.target.value)}
              placeholder="Mô tả kết quả đã thực hiện…"
              disabled={pending}
            />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Chưa, tiếp tục xử lý</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || solution.trim().length < 10}
              onClick={async (event) => {
                event.preventDefault();
                setPending(true);
                try {
                  await write(`/tickets/${ticket.id}/actions`, {
                    action: "resolve",
                    version: ticket.version,
                    note: solution,
                  });
                  setOpen(false);
                  setSolution("");
                  actions.notify(
                    "Đã xác nhận giải quyết xong",
                    "Yêu cầu đang chờ End User kiểm tra và xác nhận hoàn thành.",
                  );
                } catch {
                  // useWrite already shows the error; keep the form open for a retry.
                } finally {
                  setPending(false);
                }
              }}
            >
              {pending ? "Đang lưu…" : "Có, đã giải quyết"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function TicketCompletionButton({
  ticket,
  className,
}: {
  ticket: ApiTicket;
  className?: string;
}) {
  const [open, setOpen] = useState(false),
    [pending, setPending] = useState(false);
  const write = useWrite(),
    actions = useActions();
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="brand"
        className={className}
        disabled={ticket.status !== "Đã giải quyết" || pending}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        title={
          ticket.status === "Đã giải quyết"
            ? "Xác nhận sau khi bạn đã kiểm tra kết quả"
            : "Chỉ xác nhận sau khi người xử lý đã giải quyết xong"
        }
      >
        {ticket.status === "Đã đóng"
          ? ticket.closed_automatically
            ? "Đã tự động đóng"
            : "Đã xác nhận hoàn thành"
          : "Xác nhận hoàn thành"}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value);
        }}
      >
        <AlertDialogContent
          className="w-[calc(100%-2rem)] rounded-[20px]"
          onClick={(event) => event.stopPropagation()}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận hoàn thành yêu cầu?</AlertDialogTitle>
            <AlertDialogDescription>
              Chỉ xác nhận khi vấn đề của bạn đã được giải quyết. Ticket sẽ được đóng sau bước này.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="whitespace-pre-wrap rounded-xl bg-surface p-4 text-sm">{ticket.solution}</p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Kiểm tra lại</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={async (event) => {
                event.preventDefault();
                setPending(true);
                try {
                  await write(`/tickets/${ticket.id}/actions`, {
                    action: "confirm",
                    version: ticket.version,
                  });
                  setOpen(false);
                  actions.notify(
                    "Đã xác nhận hoàn thành",
                    "Cảm ơn bạn đã xác nhận. Yêu cầu hỗ trợ đã được đóng.",
                  );
                } catch {
                  // useWrite already shows the error; keep the form open for a retry.
                } finally {
                  setPending(false);
                }
              }}
            >
              Xác nhận hoàn thành
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function TicketResultReview({ ticket }: { ticket: ApiTicket }) {
  const [reason, setReason] = useState(""),
    [reopen, setReopen] = useState(false),
    [pending, setPending] = useState(false);
  const write = useWrite(),
    actions = useActions();
  if (ticket.status !== "Đã giải quyết") return null;
  return (
    <section className="space-y-3 rounded-xl border border-success/25 bg-success/5 p-4">
      <h3 className="font-bold">Người xử lý đã giải quyết xong</h3>
      <AutoCloseNotice ticket={ticket} />
      <p className="whitespace-pre-wrap text-sm">{ticket.solution}</p>
      <div className="flex flex-wrap gap-2">
        <TicketCompletionButton ticket={ticket} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setReopen((value) => !value)}
        >
          Yêu cầu xử lý tiếp
        </Button>
      </div>
      {reopen && (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            setPending(true);
            try {
              await write(`/tickets/${ticket.id}/actions`, {
                action: "reopen",
                version: ticket.version,
                note: reason,
              });
              setReopen(false);
              setReason("");
              actions.notify(
                "Đã gửi yêu cầu xử lý tiếp",
                "Người phụ trách sẽ tiếp tục hỗ trợ bạn trong cuộc trò chuyện này.",
              );
            } catch {
              // useWrite already shows the error; keep the form open for a retry.
            } finally {
              setPending(false);
            }
          }}
        >
          <Field label="Vấn đề còn tồn tại">
            <textarea
              required
              minLength={10}
              maxLength={10000}
              aria-label="Vấn đề còn tồn tại"
              className="field h-auto py-3"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Button variant="brand" disabled={pending || reason.trim().length < 10}>
            Gửi yêu cầu xử lý tiếp
          </Button>
        </form>
      )}
    </section>
  );
}

/** Supervisor (or Admin) hands a ticket of the wrong group back to the Helpdesk triage queue. */
export function ReturnToHelpdesk({ ticket }: { ticket: ApiTicket }) {
  const [reason, setReason] = useState(""),
    [pending, setPending] = useState(false);
  const write = useWrite(),
    actions = useActions();
  const { data: workspace } = useWorkspace();
  const user = workspace?.user;
  const canReturn =
    !!ticket.group_id &&
    (user?.role === "admin" || (user?.role === "supervisor" && user.groupId === ticket.group_id)) &&
    ["Mới", "Đang xử lý", "Chờ phản hồi"].includes(ticket.status);
  if (!canReturn) return null;
  return (
    <form
      className="space-y-3 rounded-xl border p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || reason.trim().length < 10) return;
        setPending(true);
        try {
          await write(`/tickets/${ticket.id}/return-to-helpdesk`, {
            version: ticket.version,
            note: reason,
          });
          setReason("");
          actions.notify(
            "Đã trả về Helpdesk",
            `${ticket.id} quay lại hàng đợi phân loại để Helpdesk gán nhóm khác.`,
          );
        } catch {
          // useWrite already shows the error; keep the form open for a retry.
        } finally {
          setPending(false);
        }
      }}
    >
      <h3 className="font-bold">Trả về Helpdesk</h3>
      <Field
        label="Lý do trả về"
        hint="Ví dụ: sai nhóm chuyên môn. Ticket rời khỏi nhóm và Helpdesk phân loại lại."
      >
        <textarea
          aria-label="Lý do trả về Helpdesk"
          rows={3}
          required
          minLength={10}
          maxLength={10000}
          className="field h-auto py-3"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={pending}
        />
      </Field>
      <Button type="submit" variant="outline" disabled={pending || reason.trim().length < 10}>
        {pending ? "Đang trả về…" : "Trả về Helpdesk"}
      </Button>
    </form>
  );
}
