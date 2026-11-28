# My Homework

- `so-bai-tap/` là site giáo viên để soạn đề, tạo link thi, xem bài làm, xuất Excel và giao bộ từ vựng.
- `phong-thi/` là site học sinh để làm bài, nhận kết quả và học flashcard theo link.

## Hai site Netlify từ một repo

| Site | Địa chỉ |
| --- | --- |
| Giáo viên | [Sổ Bài Tập](https://my-homework-gv.netlify.app/) |
| Học sinh | [Phòng thi](https://my-homework-hs.netlify.app/) |

Phòng thi mở công khai theo link. Sổ Bài Tập được giữ riêng tư trên Netlify và dùng tài khoản ứng dụng `gv` với mật khẩu do chủ site đặt. Giáo viên tạo một link thi trong Sổ Bài Tập để chuyển cho học sinh.

Tạo hai Netlify projects bằng **Import an existing project → GitHub**. Chọn cùng kho **hienthuongetic/My-Homework** và nhánh production `main`. Dùng package directory khác nhau cho mỗi project, để base directory ở gốc repo. Cấu hình của từng site nằm trong thư mục tương ứng.

| Project | Package directory | Build command | Publish directory |
| --- | --- | --- | --- |
| Giáo viên | `so-bai-tap` | `node netlify/build.mjs so-bai-tap` | `so-bai-tap/netlify/public` |
| Học sinh | `phong-thi` | `node netlify/build.mjs phong-thi` | `phong-thi/netlify/public` |

Khi cả hai project đã kết nối GitHub và bật **Continuous deployment**, mỗi push lên `main` sẽ kích hoạt build và deploy trên cả hai project. Dùng nhật ký deploy của từng project để xác nhận cùng SHA. Commit trên máy chỉ kích hoạt sau khi đã push lên GitHub.

## Cấu hình trước khi publish

Thiết lập qua Netlify **Environment variables**. Đặt các biến URL trong phạm vi **Builds** và các biến bí mật trong phạm vi **Functions**. Dùng phạm vi production cho thông tin đăng nhập và dữ liệu thật.

| Site | Biến | Giá trị |
| --- | --- | --- |
| Cả hai | `TEACHER_SITE_ORIGIN`, `STUDENT_SITE_ORIGIN` | Hai URL gốc HTTPS của hai site, mặc định là các địa chỉ trong bảng trên |
| GV | `NETLIFY_TEACHER_PASSWORD` | Mật khẩu riêng do chủ site đặt |
| GV | `NETLIFY_TEACHER_USER` | Tùy chọn, mặc định `gv` |
| GV và HS | `EXAM_SERVICE_CODE` (GV), `TEACHER_CODE` (HS) | Cùng một mã bí mật mạnh |
| HS | `EXAM_LINK_SECRET` | Khóa mã hóa 32 byte, biểu diễn bằng 64 ký tự hex |
| HS | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_D1_API_TOKEN` | Tùy chọn nếu muốn dùng D1 riêng |
| HS | `FIREBASE_SERVICE_ACCOUNT` | Tùy chọn, JSON của tài khoản dịch vụ Firestore |

Site GV trên Netlify dùng đăng nhập HTTP Basic qua HTTPS. Site HS mặc định lưu SQLite trong Netlify Blobs, dùng ghi có điều kiện để tránh ghi đè khi nộp đồng thời. Bộ từ và link học dùng một kho SQLite riêng. Nếu đặt biến D1 riêng, áp dụng từng tệp `phong-thi/drizzle/0000_exams.sql` và `phong-thi/drizzle/0001_vocabulary.sql` một lần theo thứ tự bằng Cloudflare dashboard hoặc Wrangler. Đấu nối Firestore là tùy chọn.

Bản dựng Netlify tạo nội dung phục vụ bởi Functions trong `netlify/app.mjs`. Thư mục publish chỉ có tệp tĩnh công khai `robots.txt`. Không đưa thông tin đăng nhập, khóa mã hóa, khóa JSON hoặc dữ liệu học sinh vào repo.

Hai site đang chạy trên ChatGPT Sites tiếp tục dùng cấu hình riêng của chúng. GitHub chỉ lưu mã nguồn. Đề và link đã tạo có thể nằm trong dữ liệu trình duyệt của GV, bài nộp cũ hiện nằm trong D1 của bản đang chạy. Chuyển sang miền Netlify hoặc D1 mới không tự chuyển dữ liệu cũ. Kiểm tra luồng GV → tạo link → HS nộp → GV xem kết quả với một đề mẫu trước khi chuyển học sinh sang miền mới.

Tham khảo [Netlify monorepos](https://docs.netlify.com/build/configure-builds/monorepos/) và [Cloudflare D1 API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/).
