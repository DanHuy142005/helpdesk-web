# Hướng dẫn test tay luồng Supervisor (quy mô vừa)

## 1. Luồng mới

```
User tạo Ticket ─► Helpdesk phân loại (ưu tiên, loại, thiết bị)
                     ├─ Từ chối / Hủy (trùng, sai, user hủy)      → "Đã từ chối"
                     ├─ Tự xử lý luôn                             → Helpdesk xử lý → "Đã giải quyết"
                     └─ Gán nhóm: Mạng / Phần cứng / Phần mềm
                           └─► Supervisor của nhóm chia việc cho 1 Technician trong nhóm
                                 ├─ Trả về Helpdesk (sai nhóm) → quay lại hàng đợi phân loại
                                 └─► Technician xử lý ⇄ Tạm chờ
                                       └─► "Đã giải quyết" ─► User xác nhận / tự đóng → "Đã đóng"
                                            └─ User từ chối kết quả → mở lại cho Technician
Quá hạn SLA: báo Supervisor của nhóm (và người đang xử lý); quá thêm 4 giờ → báo Admin.
Ticket Helpdesk tự xử lý (không có nhóm) quá hạn → báo Admin ngay.
```

## 2. Tài khoản

Mật khẩu của mọi tài khoản demo nằm trong `.runtime/demo-accounts.json` (cùng một mật khẩu).

| Vai trò | Email | Nhóm |
|---|---|---|
| Admin | admin@nexdesk.local | — |
| Helpdesk | helpdesk@nexdesk.local | — |
| Supervisor Mạng | supervisor.mang@nexdesk.local | Mạng |
| Supervisor Phần cứng | supervisor.phancung@nexdesk.local | Phần cứng |
| Supervisor Phần mềm | supervisor.phanmem@nexdesk.local | Phần mềm |
| Technician (Phạm Đức Huy) | technician@nexdesk.local | Phần mềm |
| Technician (Đặng Hoàng Nam) | technician2@nexdesk.local | Mạng |
| Technician (Trần Tiến Dũng, NV-125) | chưa có email đăng nhập được, Admin đặt lại ở trang Nhân viên | Phần cứng |
| End User | user@nexdesk.local | — |

Mỗi vai trò nên mở một cửa sổ riêng (hoặc một tab ẩn danh) để thấy thay đổi cùng lúc; trang tự cập nhật sau khoảng 3 giây.

## 3. Các ca test

### Ca 1 — Luồng chính: Helpdesk gán nhóm → Supervisor chia việc → Technician xử lý

1. **user@** → *Tạo yêu cầu hỗ trợ*: tiêu đề "Không mở được phần mềm kế toán", mô tả bất kỳ → *Gửi yêu cầu*.
   - Đúng: Ticket mới ở trạng thái **Mới**, cột phụ trách ghi **"Chờ Helpdesk phân loại"**.
2. **helpdesk@** → menu *Phân loại Ticket* → tab **Chờ phân loại** → bấm vào Ticket vừa tạo.
   - Đúng: thấy khung **"Phân loại Ticket mới"** với ba ô (Mức ưu tiên, Loại yêu cầu, Thiết bị), ô **Nhóm chuyên môn**, các nút **Gán nhóm**, **Tự xử lý luôn**, và phần **Từ chối yêu cầu**.
   - Có thông báo chuông "… Yêu cầu mới chờ Helpdesk phân loại".
3. Chọn *Cao · Phần mềm · Không liên quan thiết bị*, nhóm **Phần mềm** → **Gán nhóm**.
   - Đúng: hộp thông báo "Đã gán nhóm"; Ticket biến khỏi tab *Chờ phân loại* của mọi tài khoản Helpdesk.
4. **supervisor.phanmem@** → *Dashboard* hiện Ticket trong "Cần xử lý ngay"; menu *Chia việc* → tab **Chờ chia việc** → mở Ticket.
   - Đúng: có thông báo "… chờ trưởng nhóm chia việc"; khung **Chia việc** chỉ liệt kê Technician nhóm Phần mềm (Phạm Đức Huy), kèm số Ticket đang mở. **Không** có khung hội thoại.
   - **supervisor.mang@** không thấy Ticket này.
5. Chọn Phạm Đức Huy → **Giao việc**.
   - Đúng: "Đã chia việc"; Ticket chuyển sang tab *Đang xử lý*, trạng thái **Đang xử lý**.
6. **technician@** → *Công việc được giao* thấy Ticket; *Xử lý sự cố* → chat với user, bấm *Chờ phản hồi* rồi tiếp tục, cuối cùng *Đã giải quyết xong* (ghi kết quả ≥ 10 ký tự).
   - Đúng: trạng thái **Đã giải quyết**. Technician **không còn** nút "Chuyển cho Helpdesk".
7. **user@** → *Theo dõi trạng thái* → bấm **Yêu cầu xử lý tiếp** (nhập lý do ≥ 10 ký tự).
   - Đúng: Ticket quay về **Đang xử lý**, vẫn do Phạm Đức Huy xử lý.
8. Technician giải quyết lại → user **Xác nhận hoàn thành**.
   - Đúng: **Đã đóng**; lịch sử Ticket (Admin xem) có các bước *Đã gán nhóm → giao cho Phạm Đức Huy → … → Đã đóng*.

### Ca 2 — Supervisor trả về Helpdesk (sai nhóm)

1. user@ tạo Ticket "Mất mạng tầng 3". helpdesk@ phân loại nhưng **cố tình** gán nhóm **Phần mềm**.
2. supervisor.phanmem@ mở Ticket → khung **Trả về Helpdesk**, nhập "Sự cố mạng, không thuộc nhóm phần mềm" → **Trả về Helpdesk**.
   - Đúng: Ticket rời trang của Supervisor; trạng thái **Mới**, phụ trách "Chờ Helpdesk phân loại". Helpdesk có thông báo "… Trưởng nhóm trả về Helpdesk để phân loại lại".
   - Lý do dưới 10 ký tự: nút bị khóa.
3. helpdesk@ mở lại Ticket (phân loại cũ được giữ) → chọn nhóm **Mạng** → *Gán nhóm*.
4. supervisor.mang@ giao cho Đặng Hoàng Nam → **technician2@** thấy Ticket.

### Ca 3 — Helpdesk tự xử lý luôn

1. user@ tạo Ticket "Quên mật khẩu email". helpdesk@ phân loại → **Tự xử lý luôn**.
   - Đúng: "Đã nhận xử lý"; Ticket sang tab **Của tôi**, người phụ trách là Lý Mỹ Duyên, không có nhóm.
2. helpdesk@ → *Xử lý sự cố* → chat, *Đã giải quyết xong*. user@ xác nhận → **Đã đóng**.

### Ca 4 — Từ chối / Hủy

1. user@ tạo Ticket trùng nội dung với Ticket khác.
2. helpdesk@ mở Ticket → ô **Lý do từ chối / hủy**: "Trùng với yêu cầu TK-… đang xử lý" → **Từ chối yêu cầu**.
   - Đúng: trạng thái **Đã từ chối** (màu đỏ); Ticket rời hàng đợi; user@ nhận thông báo "… Helpdesk đã từ chối yêu cầu", không chat được nữa.
3. User tự hủy trước khi có người nhận: user@ mở Ticket mới → **Thu hồi Ticket** → trạng thái **Đã thu hồi**.

### Ca 5 — Leo thang SLA

Mức ưu tiên **Khẩn cấp** có SLA 15 phút. Tiến trình nền kiểm tra mỗi 15 giây.

1. Làm Ca 1 tới bước 5 với mức ưu tiên **Khẩn cấp**, rồi chờ quá 15 phút (hoặc chọn một Ticket đang mở đã quá hạn).
   - Đúng: **supervisor.phanmem@** và **technician@** nhận thông báo "TK-…: đã quá hạn SLA…"; Dashboard của Supervisor đếm vào ô **Quá hạn SLA**; Admin **chưa** nhận.
2. Sau hạn SLA thêm **4 giờ** mà Ticket vẫn chưa giải quyết:
   - Đúng: **admin@** nhận "TK-…: quá hạn SLA hơn 4 giờ, cần Admin can thiệp"; *Báo cáo → Nhật ký* có dòng `sla-escalate-admin`.
   - Mỗi bước chỉ báo **một lần** cho mỗi hạn SLA.
3. Ticket Helpdesk tự xử lý (Ca 3) quá hạn → Admin được báo ngay ở bước 1 (không có Supervisor).

Muốn thử nhanh không phải chờ: chạy `npm run test:api`, test
*"Overdue SLA alerts the group Supervisor and handler first, then Admin four hours later"* mô phỏng đúng hai mốc thời gian này.

### Ca 6 — Phân quyền (kết quả đúng là bị chặn)

| Thử | Kết quả đúng |
|---|---|
| technician@ mở trang `/supervisor` | "Bạn không có quyền vào cổng này" |
| supervisor.mang@ mở Ticket của nhóm Phần mềm qua đường dẫn | "Không tìm thấy Ticket…" |
| Supervisor gửi tin nhắn trong Ticket | Không có ô chat (API trả 403) |
| Supervisor giao cho Technician nhóm khác | "Kỹ thuật viên phải thuộc nhóm đang phụ trách Ticket" |
| Admin → Nhân viên: tạo Supervisor thứ hai cho cùng nhóm | "Nhóm này đã có Supervisor đang hoạt động" |
| Admin → Nhân viên: tạo Technician không chọn nhóm | "Chọn nhóm chuyên môn cho Technician hoặc Supervisor" |

### Ca 7 — Admin giám sát

admin@ → *Quản lý Ticket*: tab **Chờ Helpdesk phân loại** và **Chờ trưởng nhóm chia việc** đếm đúng số Ticket ở mỗi bước. Admin mở Ticket đã gán nhóm vẫn có khung *Chia việc* và *Trả về Helpdesk* để can thiệp khi quá hạn.

## 4. Đồng bộ CSDL

- Máy mới / CSDL rỗng: `npm run db:seed` tạo luôn ba Supervisor và gán nhóm cho Technician.
- CSDL đã có dữ liệu (Supabase): `npm run db:backup` rồi `npm run db:groups`. Lệnh này chạy migration `backend/db/010-support-groups.sql`, tạo ba tài khoản Supervisor (dùng chung mật khẩu demo), gán nhóm cho Technician theo chức vụ và gán nhóm cho các Ticket họ đang xử lý. Chạy lại nhiều lần không tạo trùng.
