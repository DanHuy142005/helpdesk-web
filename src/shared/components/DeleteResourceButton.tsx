import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useWrite } from "../api/client";

const labels = {
  assets: "tài sản",
  departments: "phòng ban",
  documents: "tài liệu",
  software: "phần mềm",
};

export function DeleteResourceButton({
  resource,
  id,
  name,
  className,
}: {
  resource: keyof typeof labels;
  id: string;
  name: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const write = useWrite();
  const label = `Xóa ${labels[resource]}`;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (pending) return;
        setError("");
        setOpen(value);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={className}
          aria-label={`${label}: ${name}`}
          title={label}
          onClick={(event) => event.stopPropagation()}
        >
          <Trash2 className="text-danger" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        className="w-[calc(100%-2rem)] rounded-[20px]"
        onClick={(event) => event.stopPropagation()}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{label}?</AlertDialogTitle>
          <AlertDialogDescription>
            {resource === "documents"
              ? `Tài liệu “${name}” và các tệp đính kèm sẽ bị xóa vĩnh viễn.`
              : `Bản ghi “${name}” sẽ bị xóa vĩnh viễn nếu không còn dữ liệu liên kết.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Quay lại</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={async (event) => {
              event.preventDefault();
              setPending(true);
              setError("");
              try {
                await write(`/${resource}/${encodeURIComponent(id)}`, {}, "DELETE");
                toast.success(`Đã xóa ${labels[resource]}.`);
                setOpen(false);
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : "Không thể xóa bản ghi.");
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Đang xóa…" : "Xóa vĩnh viễn"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
