
## Khu vực Admin và Organizer

- Khởi chạy bằng `npm install` rồi `npm run dev` (hoặc `npm start`).
- Đặt `MONGODB_URI` và `SESSION_SECRET` trong môi trường; `SESSION_SECRET` phải có ít nhất 32 ký tự.
- Tài khoản Organizer có thể đăng ký qua `/auth/register`. Admin không được đăng ký công khai; tài khoản cần được cấp `role: "admin"` trực tiếp trong MongoDB.
- `/admin` và `/organizer` kiểm tra session và vai trò tại backend. Cookie session có thời hạn 8 giờ, HttpOnly và SameSite=Lax.
- Đăng nhập và đăng ký tình nguyện viên dùng các trang `/auth/login` và `/auth/register`; các API bên dưới dùng cookie phiên đăng nhập hiện có.

## API tình nguyện viên

Các endpoint `/api/volunteer/*` yêu cầu đăng nhập bằng tài khoản `volunteer` và trả JSON:

- Dashboard tình nguyện viên tải hồ sơ, hoạt động, đăng ký, chiến dịch, lịch sử và chứng nhận trực tiếp từ các API này; thay đổi hồ sơ, đăng ký hoạt động và yêu cầu tiếp sức được lưu vào MongoDB.
- `GET/PATCH /api/volunteer/profile`: xem/cập nhật họ tên, số điện thoại, giới thiệu, kỹ năng, sở thích, lịch rảnh và khu vực. Email đăng nhập không thể đổi qua API này.
- `POST /api/volunteer/profile/avatar`: tải ảnh JPEG/PNG/WebP tối đa 1 MB bằng JSON `{ "dataUrl": "data:image/jpeg;base64,..." }`.
- `GET /api/volunteer/activities`: tìm hoạt động đang mở theo `q`, `location`, `category`, `startDate`, `endDate`, `page`.
- `GET /api/volunteer/activities/:activityId`: xem yêu cầu, nhiệm vụ và trạng thái đăng ký.
- `POST/DELETE /api/volunteer/activities/:activityId/registrations`: đăng ký hoặc hủy đăng ký.
- `GET /api/volunteer/registrations`: xem trạng thái xét duyệt và nhiệm vụ được giao.
- `GET /api/volunteer/campaigns` và `GET /api/volunteer/campaigns/:campaignId`: xem chiến dịch, tiến độ đã xác nhận và cập nhật minh bạch.
- `POST /api/volunteer/campaigns/:campaignId/donations`: ghi nhận dự định ủng hộ tiền (`kind: "money"`) hoặc hiện vật (`kind: "in_kind"`).
- `GET /api/volunteer/donations`, `GET /api/volunteer/donations/:donationId/receipt` và `/receipt/download`: tra cứu lịch sử; biên nhận chỉ có sau khi ban tổ chức xác nhận.
- `GET /api/volunteer/journey`, `GET /api/volunteer/certificates`, `GET /api/volunteer/certificates/:certificateId/download`: lịch sử, giờ đã xác minh, kỹ năng, huy hiệu và chứng nhận.

## API ban tổ chức

Các endpoint `/api/organizer/*` yêu cầu đăng nhập bằng tài khoản `organizer`. Ban tổ chức có thể tạo/cập nhật hoạt động và chiến dịch; xem, duyệt/từ chối đăng ký; phân công nhiệm vụ; xác nhận hoàn thành, giờ và kỹ năng để cấp chứng nhận; cập nhật sao kê/giải ngân; xác nhận khoản tiếp sức.

Ví dụ tạo hoạt động (ngày giờ ISO 8601):

```json
{
  "title": "Làm sạch bãi biển",
  "description": "Thu gom và phân loại rác tại khu vực bờ biển.",
  "location": "Quy Nhơn",
  "category": "Môi trường",
  "startsAt": "2027-01-15T07:00:00+07:00",
  "endsAt": "2027-01-15T11:00:00+07:00",
  "registrationOpensAt": "2026-12-10T00:00:00+07:00",
  "registrationClosesAt": "2027-01-14T23:59:00+07:00",
  "capacity": 30,
  "requiredSkills": ["Hậu cần"],
  "tasks": [{ "title": "Phân loại rác", "description": "Tách rác tái chế và rác thải." }],
  "status": "open"
}
```

Sau khi duyệt đăng ký bằng trạng thái `approved`, ban tổ chức gọi endpoint `/complete` với `{ "verifiedHours": 4, "verifiedSkills": ["Hậu cần"] }` để ghi giờ đã xác minh và cấp chứng nhận.

## Giới hạn thanh toán

API hiện chỉ ghi nhận yêu cầu tiếp sức ở trạng thái chờ xác nhận. Chưa tích hợp ngân hàng, cổng thanh toán, webhook hoặc đối soát tự động; không có giao dịch tiền thật được thực hiện. Tiến độ gây quỹ chỉ tính các khoản tiền đã được ban tổ chức xác nhận. Biên nhận điện tử chỉ cấp sau xác nhận. Tệp chứng nhận/biên nhận tải xuống là HTML có thể in hoặc lưu thành PDF từ trình duyệt.

Các chức năng moderation, activity log, inventory, resource allocation, finance và báo cáo tổng hợp vẫn chưa được triển khai.

Chạy kiểm thử bằng `npm test`.

## Cấu trúc thư mục
public/
  css/
  images/
  js/
research/
src/
  config/
  controllers/
  middleware/
  models/
  routes/
  services/
  utils/
  validators/
  views/
tests/
uploads/
server.js
