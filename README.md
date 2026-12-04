
## Khu vực Admin và Organizer

- Khởi chạy bằng `npm install` rồi `npm run dev` (hoặc `npm start`).
- Đặt `MONGODB_URI` và `SESSION_SECRET` trong môi trường; `SESSION_SECRET` phải có ít nhất 32 ký tự.
- Tài khoản Organizer có thể đăng ký qua `/auth/register`. Admin không được đăng ký công khai; tài khoản cần được cấp `role: "admin"` trực tiếp trong MongoDB.
- `/admin` và `/organizer` kiểm tra session và vai trò tại backend. Cookie session có thời hạn 8 giờ, HttpOnly và SameSite=Lax.
- Người dùng, tài khoản organizer, bài viết và thông báo hiện có được đọc từ MongoDB. Campaign, duyệt hồ sơ, moderation reports, activity log, volunteer assignment/attendance, donations, inventory, resource allocation, finance và nghiệp vụ báo cáo chưa có model/API nên giao diện hiển thị rõ trạng thái chưa hỗ trợ.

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
