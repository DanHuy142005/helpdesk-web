-- Update the stock workflow guide while preserving customized articles.
UPDATE documents
SET content = 'Nhân viên gửi yêu cầu. Admin phân công Helpdesk hoặc Technician. Người được giao giải quyết và chat với người yêu cầu. Technician đang phụ trách có thể chọn một nhân viên Helpdesk để bàn giao trực tiếp kèm lý do. Người phụ trách ghi kết quả. Người yêu cầu xác nhận đóng hoặc yêu cầu xử lý tiếp.',
    updated_at = now()
WHERE title = 'Quy trình xử lý sự cố CNTT'
  AND content = 'Nhân viên gửi yêu cầu. Admin phân công Helpdesk hoặc Technician. Người được giao giải quyết và chat với người yêu cầu. Technician có thể trả Ticket về hàng đợi Helpdesk kèm lý do để Admin phân công lại. Người phụ trách ghi kết quả. Người yêu cầu xác nhận đóng hoặc yêu cầu xử lý tiếp.';
