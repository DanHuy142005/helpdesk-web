# Báo cáo kiểm thử Helpdesk — 20/12/2026

Mọi thao tác ghi dữ liệu chạy trên PostgreSQL tạm và web cổng 5193. Database Supabase
trong `.env` không được dùng, nên kết quả dưới đây là của **mã nguồn hiện tại**, không phải
của dữ liệu hay đường mạng Supabase thật.

## 1. Kết quả

| Loại kiểm thử | Lệnh | Kết quả |
| --- | --- | --- |
| Kiểu dữ liệu | `npm run typecheck` | Đạt |
| Lint | `npm run lint` | Đạt: 0 lỗi, 11 cảnh báo (trước đó treo hơn 10 phút) |
| Unit | `npm run test:unit` | 36 đạt; thêm 2 test đánh dấu lỗi đã biết (trước đó chỉ có 1 test) |
| Tích hợp API + PostgreSQL | `npm run test:api` | 37/37 đạt (lệnh in 47 vì gồm cả 10 unit test backend) |
| System test trên Edge | `npm run test:system` | 4/4 bộ đạt: nghiệp vụ, quản trị, SLA/tự đóng, đăng nhập/OTP |
| Tải, khối lượng, quá tải | `npm run test:load` | Xem mục 6 |

**Chạy lại ngày 27/12/2026** sau khi sửa quy trình quên mật khẩu: `npm run typecheck` đạt; test web (Vitest) 29/29 đạt;
`npm run test:api` 57/57 đạt (43 test tích hợp + 14 unit test backend). Các số trong bảng trên là của lần đo 20/12.

System test **test được** trên localhost. Phần chưa test được và lý do:

- Gửi SMS OTP thật: chưa có nhà cung cấp SMS. Từ 27/12 có **hộp thư ảo** `/hop-thu-ao` (bật bằng `VIRTUAL_MAILBOX=on`)
  để nhận mã OTP ngẫu nhiên khi demo; luồng này đã có test tự động.
- Bản Docker: Docker Desktop không chạy lúc kiểm thử.
- Supabase thật, độ trễ Internet, HTTPS/tên miền: không ghi dữ liệu thử vào database thật.
- Safari, Firefox, điện thoại thật: mới giả lập màn hình 390 px trên Edge.

## 2. Lỗi của app

Tất cả đã tái hiện được. **Cập nhật 25/12/2026:** đã sửa cả 15 lỗi; mục 1–9 trên nhánh `fix/muc-1-9`, mục 10–15 trong PR #3 và #4. Mục 1–9 đều có test tự động, trừ mục 3 và 7 là giao diện, cần kiểm tra tay.
**Cập nhật 27/12/2026:** cách sửa mục 11 gây ra lỗi mới (mục 16) khi dùng thử thật; đã sửa lại mục 11 và sửa mục 16 trên nhánh `fix/otp-hop-thu`.

| # | Mức | Lỗi | Vị trí | Cách sửa |
| --- | --- | --- | --- | --- |
| 1 | Nghiêm trọng | **Biết số điện thoại là chiếm được tài khoản**: OTP luôn là 123456. Đã thử đặt lại mật khẩu và đăng nhập thành công khi không có quyền gì | `backend/otp.mjs:9` | Sinh OTP ngẫu nhiên, gửi SMS/email thật. Chưa có SMS thì tắt chức năng khi mở web ra Internet. **Đã sửa:** mã ngẫu nhiên khi có SMS hoặc hộp thư ảo; máy chủ thật không có kênh gửi thì tắt chức năng |
| 2 | Nghiêm trọng | **Cả API sập** khi database ngắt một kết nối đang rảnh (Supabase bảo trì, mất mạng): tiến trình Node thoát mã 1 | `backend/db.mjs:12` | Thêm `pool.on("error", …)` để ghi log, không để lỗi làm dừng tiến trình |
| 3 | Cao | **Sửa nhân viên chưa có phòng ban sẽ tự gán họ vào phòng đầu danh sách**, dù chỉ đổi chức vụ | `src/shared/api/Actions.tsx:460` | Thêm lựa chọn “Chưa có phòng ban” và chọn sẵn khi giá trị trống |
| 4 | Cao | **Lọc ngày và báo cáo lệch múi giờ**: ticket tạo 00:00–06:59 giờ Việt Nam bị tính sang ngày hôm trước | `src/shared/api/data.ts:36,74`, `src/portals/admin/pages/TicketsPage.tsx:31`, `backend/workspace.mjs:10` | Đổi sang ngày theo `Asia/Ho_Chi_Minh` ở cả web và SQL |
| 5 | Cao | **Một người nhập sai 30 lần làm mọi người không đăng nhập được 15 phút** khi web nằm sau proxy/tunnel, vì mọi người chung một IP | `backend/auth.mjs:66` | Cấu hình `trust proxy` đúng proxy; giới hạn theo IP kèm email |
| 6 | Cao | Mất database thì API trả **400 “Yêu cầu không hợp lệ”**, không ghi log; `/api/health` cũng trả 400 | `backend/app.mjs:133` | Lỗi không nhận diện được trả 500/503 và ghi log |
| 7 | Trung bình | Không có nút **“Chờ phản hồi”/“Tiếp tục”** dù API đã hỗ trợ, nên trạng thái này không dùng được | `backend/tickets.mjs:434` | Thêm nút, hoặc bỏ trạng thái khỏi nghiệp vụ |
| 8 | Trung bình | Biểu đồ SLA 12 tháng cộng nhầm ticket cùng tháng của **năm trước** | `src/shared/api/data.ts:276` | So sánh cả năm và tháng |
| 9 | Trung bình | Tài liệu dài bị từ chối bằng tiếng Anh (`request entity too large`), dù giới hạn cho phép 100.000 ký tự; đã thử 70.000 ký tự tiếng Việt | `backend/app.mjs:24` | Tăng giới hạn cho tài liệu và dịch thông báo |
| 10 | Trung bình | Màn hình dưới 640 px bị ẩn nút **Thông báo** và **Lịch** | `src/shared/layout/Topbar.tsx:61` | Đưa hai nút vào menu di động |
| 11 | Trung bình | Dò được số điện thoại nào có tài khoản: yêu cầu OTP lần 2 trả 429 nếu có, 200 nếu không | `backend/otp.mjs:64` | Trả cùng một phản hồi. Cách sửa đầu (25/12) trả 200 cho cả hai nhưng không tạo mã mới, gây ra mục 16. **Sửa lại 27/12:** cả số có và không có tài khoản đều trả 429 với cùng thông báo “Mã vừa được gửi… chờ 60 giây” |
| 12 | Thấp | License hết hạn **đúng hôm nay** không được tính vào “Sắp hết hạn” | `src/portals/admin/pages/SoftwarePage.tsx:106` | So với đầu ngày hôm nay |
| 13 | Thấp | Phòng ban chưa có đánh giá lại hiện “0% hài lòng” | `src/shared/api/data.ts:113` | Hiện “Chưa có đánh giá” |
| 14 | Thấp | Kho hướng dẫn chỉ tìm trong tiêu đề và 130 ký tự đầu | `src/shared/api/data.ts:122` | Tìm trong toàn bộ nội dung |
| 15 | Thấp | Nút chuyển trang trước/sau không có tên cho trình đọc màn hình; trang 404 bằng tiếng Anh | `src/shared/components/DataTable.tsx:182`, `src/routes/__root.tsx:22` | Thêm `aria-label`, dịch trang 404 |
| 16 | Cao | **Quên mật khẩu bằng hộp thư ảo không dùng được** (phát hiện 27/12 khi dùng thử): rời trang đăng nhập để mở hộp thư ảo, quay lại thì mất bước nhập OTP, phải yêu cầu mã lại. Yêu cầu lại trong 60 giây thì hệ thống không tạo mã mới nhưng vẫn báo đã gửi, nên nhập mã nào cũng báo “mã đã hết hiệu lực” | `src/shared/pages/LoginPage.tsx`, `backend/otp.mjs:96` | **Đã sửa:** bước nhập OTP được giữ lại 5 phút (bằng thời hạn của mã) khi rời trang rồi quay lại; yêu cầu lại quá sớm thì báo rõ “dùng mã vừa gửi hoặc chờ 60 giây”. Test tự động cho phía server; phía giao diện cần kiểm tra tay |

Cần nhóm quyết định nghiệp vụ, chưa coi là lỗi:

- SLA vẫn chạy khi đang chờ người dùng phản hồi, và ticket mở lại giữ hạn cũ nên có thể quá hạn ngay.
- “Tuân thủ SLA” trong báo cáo tính theo lúc **tiếp nhận**, còn cảnh báo quá hạn tính theo lúc **giải quyết**.

Đã thử và đạt: phân quyền bốn vai trò, tạo/phân công/chuyển/giải quyết/mở lại/đóng/thu hồi/xóa
ticket, ảnh đính kèm, chat hai chiều, đánh giá, thông báo, lịch, tìm kiếm, phòng ban, nhân viên,
khóa tài khoản, nhập Excel, tài sản, license, tài liệu, xuất CSV, nhật ký, đổi mật khẩu, nhiều tab,
chống XSS/CSRF, 25 trang không tràn ngang ở 390 px.

## 3. Lint: những chỗ viết chưa cẩn thận

**Trước khi sửa: 17.015 vấn đề, gồm 17.004 lỗi và 11 cảnh báo.** Số này đếm trên mã nguồn, không tính
`.runtime`, vì lệnh lint gốc quét cả thư mục đó và không chạy xong.

| Loại | Trước khi sửa | Sau khi sửa |
| --- | --- | --- |
| Lỗi định dạng (`prettier/prettier`), gần như đều do xuống dòng CRLF | 16.987 | 0 |
| Lỗi khối `catch {}` rỗng (`no-empty`) | 17 | 0 |
| Cảnh báo xuất hàm chung file với component | 10 | 10 |
| Cảnh báo thiếu phụ thuộc `useEffect` | 1 | 1 |
| **Tổng** | **17.015** | **11** |

1. **ESLint quét cả thư mục `.runtime`** (564 file, 13 MB bản build), nên chạy mãi không xong. Đã loại trừ.
2. **16.987 lỗi định dạng gần như đều do xuống dòng CRLF của Windows**, không phải do code. Đã đặt
   `endOfLine: auto`; chỉ khoảng 20 file sai định dạng thật và đã được định dạng lại.
3. **17 khối `catch {}` rỗng** ở `Actions.tsx` (6), `TicketOutcomes.tsx` (5), `SlaPage.tsx`,
   `NewRequestPage.tsx`, `Attachments.tsx`, `TicketClassification.tsx`, `TicketConversation.tsx`,
   `TicketDetailPanel.tsx`. Đã kiểm tra từng chỗ: `useWrite` đã báo lỗi cho người dùng, nên chỉ thêm
   chú thích, không đổi hành vi.
4. **Còn 11 cảnh báo**: 10 chỗ xuất hàm chung file với component (chỉ ảnh hưởng tải nóng khi lập
   trình) và `AccessGate.tsx:26` thiếu phụ thuộc của `useEffect` (nên xem lại, chưa thấy gây lỗi).
5. ESLint không báo nhưng nên dọn: `start-docker.mjs` ở thư mục gốc trùng `scripts/start-docker.mjs` và sai đường dẫn
   import; `src/Dockerfile` trùng `Dockerfile`; luật biến không dùng đang tắt.

## 4. Unit test: đã thêm và gợi ý tiếp

Trước đây có 1 test (trang chủ `/` khớp đúng trang). Đã thêm **37 test**: 35 test đạt và 2 test đánh dấu
lỗi đã biết. Tổng hiện tại: 36 đạt + 2 đánh dấu lỗi.

**Backend — `backend/test/unit.test.mjs` (10 test)**

1. Số điện thoại viết nhiều kiểu đều chuẩn hóa về một số.
2. Số điện thoại sai bị từ chối; để trống thì bỏ liên kết.
3. Mật khẩu được băm có muối, kiểm tra đúng/sai chính xác.
4. Thông tin người dùng trả về không lộ mật khẩu băm hay mã CSRF.
5. Mã phiên được băm ổn định, không trả lại mã gốc.
6. Mỗi vai trò chỉ xem được ticket trong phạm vi của mình; Admin xem tất cả.
7. Chỉ người gửi và người đang xử lý đọc được hội thoại.
8. Tệp đính kèm phải đúng loại, tối đa 5 MB và 10 tệp.
9. Hạn SLA đúng 15, 30, 120, 1.440 phút; ưu tiên cao hơn thì hạn ngắn hơn.
10. Lưu dữ liệu thành công thì ghi nhận, lỗi thì hoàn tác, luôn trả kết nối.

**Trạng thái và SLA — `src/test/ticket-rules.test.ts` (11 test)**

- 11–17. Bảy trạng thái ticket, mỗi trạng thái một test: đang mở hay đã kết thúc.
- 18\. Mức “Khẩn cấp” có màu cảnh báo nổi bật.
- 19\. Chỉ quá hạn khi đã qua hạn, đúng giờ hạn thì chưa tính.
- 20\. Ticket đã giải quyết, đóng hoặc thu hồi không bị báo quá hạn.
- 21\. Nhận biết ticket giải quyết trễ so với hạn.

**Bảng dữ liệu — `src/test/data-table.test.tsx` (5 test)**

- 22\. Mỗi trang 10 dòng, trang cuối hiện phần còn lại.
- 23\. Tìm kiếm trên mọi trang, không phân biệt hoa thường, quay về trang 1.
- 24\. Khi bớt dữ liệu thì lùi về trang cuối còn tồn tại.
- 25\. Không có dữ liệu thì hiện thông báo.
- 26\. Mở dòng bằng chuột và bằng phím Enter.

**Gọi API từ web — `src/test/api-client.test.ts` (5 test)**

- 27\. Luôn gửi mã tab; chỉ gửi mã CSRF khi ghi dữ liệu.
- 28\. Tải tệp lên thì để trình duyệt tự đặt kiểu nội dung.
- 29\. Giữ thông báo lỗi của server, bỏ lỗi sai cấu trúc.
- 30\. Server trả trang HTML lỗi thì hiện thông báo dễ hiểu.
- 31\. Hết phiên thì báo đăng nhập lại; nhập sai mật khẩu thì không.

**Số liệu dashboard — `src/test/portal-data.test.ts` (6 test)**

- 32\. Hệ thống chưa có dữ liệu vẫn trả số liệu an toàn.
- 33\. Đếm đúng ticket mở, chưa phân công, đã hoàn tất.
- 34\. Tính đúng điểm đánh giá, CSAT, thời gian phản hồi, SLA.
- 35\. Cảnh báo ticket còn dưới 15 phút và ghi nhãn quá hạn.
- 36\. *Đánh dấu lỗi số 4:* lọc ngày phải theo ngày Việt Nam.
- 37\. *Đánh dấu lỗi số 8:* biểu đồ SLA không cộng nhầm năm trước.

Test 36 và 37 từng dùng `it.fails` để đánh dấu lỗi 4 và 8; hai lỗi đã sửa nên nay là test thường.

Nên viết tiếp, theo thứ tự:

1. Đọc file Excel: thiếu cột, trùng cột, ô dạng số, quá 50 dòng (cần tách `readEmployees` ra file riêng).
2. Form nhân viên: trường trống, lỗi theo từng ô (bắt được lỗi số 3).
3. `AccessGate`: chưa đăng nhập, sai vai trò, mất kết nối.
4. `tab-session`: nhân đôi tab, trình duyệt chặn lưu trữ.
5. Xử lý lỗi của `app.mjs`: mỗi loại lỗi ra đúng mã HTTP (bắt được lỗi số 6).

## 5. UAT nên xét theo tiêu chí gì

UAT do **người dùng thật** thực hiện, mỗi vai trò ít nhất 2 người, không có lập trình viên chỉ dẫn.

| Nhóm | Tiêu chí | Ngưỡng đề xuất |
| --- | --- | --- |
| Đúng nghiệp vụ | Đi hết luồng tạo → phân công → xử lý → xác nhận → đánh giá | 100% kịch bản chính đạt |
| Đúng quyền | Không ai thấy hoặc sửa dữ liệu ngoài phạm vi | 0 vi phạm |
| Đúng số liệu | Dashboard, SLA và CSV khớp khi đếm tay 20 ticket | 100% khớp |
| Dễ dùng | Người mới tự gửi yêu cầu | Từ 90% làm được, dưới 3 phút |
| Tốc độ | Cảm nhận khi mở trang và lưu | Dưới 2 giây |
| Thông báo lỗi | Người dùng hiểu và tự sửa được | Không có thông báo khó hiểu |
| Hài lòng | Khảo sát 1–5 | Trung bình từ 4 |

**Nghiệm thu khi** không còn lỗi Nghiêm trọng/Cao, từ 95% kịch bản đạt, các lỗi còn lại có hạn sửa và đại
diện từng vai trò ký xác nhận. Theo tiêu chí này app **chưa nên nghiệm thu** vì còn lỗi 1–6. *Cập nhật 27/12:* lỗi 1–6 và 16 đã sửa; cần chạy
lại UAT trước khi kết luận.

Kịch bản mẫu:

| Vai trò | Kịch bản | Kết quả mong đợi |
| --- | --- | --- |
| End User | Gửi yêu cầu kèm 2 ảnh, nhắn tin, xác nhận, chấm sao | Theo dõi được từng bước |
| End User | Thu hồi yêu cầu chưa phân công | Trạng thái “Đã thu hồi” |
| Admin | Phân loại, phân công; nhập 5 nhân viên từ Excel; xuất báo cáo tháng | Đúng người nhận, số liệu khớp |
| Technician | Xử lý, ghi chú nội bộ, chuyển cho Helpdesk | Người dùng không thấy ghi chú nội bộ |
| Helpdesk | Nhận ticket chuyển sang và giải quyết | Người dùng nhận được kết quả |

## 6. Hiệu năng khi chưa có VPS

**Test trên localhost được.** Kết quả đủ để tìm điểm nghẽn, so sánh trước/sau khi sửa và biết app
hỏng kiểu gì khi quá tải. Kết quả **không** cho biết số người dùng tối đa trên server thật, vì CPU, mạng
và khoảng cách tới database đều khác.

Đo ngày 20/12/2026 trên máy 8 nhân, 16 GB. Mỗi “tab mở” tải lại dữ liệu mỗi 3 giây như web thật:

**Cách đọc p50, p90, p95.** Xếp thời gian chờ của mọi yêu cầu từ nhanh đến chậm, ví dụ 100 yêu cầu:

- **p50**: 50 yêu cầu nhanh hơn hoặc bằng số này, tức là mức chờ điển hình.
- **p90**: 90 yêu cầu nhanh hơn hoặc bằng số này, 10 yêu cầu còn lại chậm hơn. Báo cáo này không dùng p90.
- **p95**: 95 yêu cầu nhanh hơn hoặc bằng số này, 5 yêu cầu còn lại chậm hơn.

Ví dụ p95 = 212 ms: cứ 100 lần tải thì khoảng 95 lần xong trong 0,212 giây. Không chỉ dùng trung bình vì
vài lần rất chậm có thể bị nhiều lần nhanh che mất.

| Kịch bản | p50 | p95 | Lỗi | Dung lượng mỗi lần tải |
| --- | --- | --- | --- | --- |
| Khoảng 100 ticket, 100 tab | 14 ms | 30 ms | 0% | 84 KB |
| Khoảng 100 ticket, 200 tab | 11 ms | 43 ms | 0% | 132 KB |
| 2.000 ticket, 100 tab | 42 ms | 212 ms | 0% | 582 KB |
| 2.000 ticket, **200 tab** | **3.869 ms** | **4.974 ms** | 0% | 595 KB |
| 2.000 ticket, 50 client gửi liên tục | 1.190 ms | 1.341 ms | 0% | 634 KB |

Số ticket tăng dần trong lúc đo vì kịch bản có tạo ticket mới. Mỗi mức đo một lần, 15 giây.

- Với 2.000 ticket, máy này đáp ứng tốt 100 tab và **quá tải ở 200 tab**: chậm nhưng không lỗi, không sập.
- Điểm nghẽn: `/api/workspace` gửi lại **toàn bộ** dữ liệu mỗi 3 giây (`src/shared/api/client.ts:73`).
  Riêng Admin tải khoảng **2,8 MB mỗi 3 giây** cho mỗi tab. Qua Internet sẽ chậm hơn nhiều.
- Nên sửa: phân trang ticket ở server, không gửi nội dung tài liệu trong danh sách, chỉ tải khi có thay
  đổi hoặc giãn chu kỳ lên 10–15 giây, bật nén gzip.

```powershell
npm run test:load
npm run test:load -- --users 50,100,200 --tickets 2000,5000 --seconds 30
```

Trước khi đo: đóng ứng dụng nặng, cắm sạc, đo 3 lần rồi lấy giá trị giữa. Khi cần số gần thật hơn,
hãy thuê VPS theo giờ hoặc chạy app ở máy này và bộ tạo tải ở máy khác cùng mạng LAN. Không bắn tải
vào Supabase hoặc Cloudflare Quick Tunnel vì có thể bị giới hạn hoặc khóa.

## 7. Kiểm tra hồi quy nhanh

| Khi nào | Lệnh | Thời gian đo được |
| --- | --- | --- |
| Sau mỗi lần sửa, trước khi commit | `npm run test:quick` (kiểu dữ liệu, lint, unit, API) | 25 giây |
| Trước khi gộp nhánh, demo, nộp bài | `npm run test:system` | Khoảng 3 phút |
| Khi sửa truy vấn hoặc dashboard | `npm run test:load` | Khoảng 2–3 phút |

Mỗi khi sửa lỗi: viết test tái hiện lỗi trước (đỏ), sửa code (xanh), chạy `test:quick`.

**Không chạy `npm run test:e2e` trực tiếp khi `.env` trỏ tới Supabase**: lệnh cũ này tạo và xóa ticket trên
web đang mở ở cổng 5173, tức là trên dữ liệu thật. Dùng `npm run test:system`. Không chạy `test:system` và
`test:load` cùng lúc vì dùng chung cổng.
