import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/shared";
import { MailboxPage } from "@/shared/pages/MailboxPage";

export const Route = createFileRoute("/hop-thu-ao")({
  head: () => pageHead("Hộp thư ảo · NexDesk", "Nhận mã OTP đặt lại mật khẩu NexDesk."),
  component: MailboxPage,
});
