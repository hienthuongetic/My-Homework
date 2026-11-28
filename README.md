# My Homework

- `so-bai-tap/` là site giáo viên để soạn đề, tạo link thi, xem bài làm, xuất Excel và giao bộ từ vựng.
- `phong-thi/` là site học sinh để làm bài, nhận kết quả và học flashcard theo link.

## Cloudflare Workers Free

| Worker | Thư mục gốc | Địa chỉ |
| --- | --- | --- |
| `my-homework-gv` | `so-bai-tap` | [Sổ Bài Tập](https://my-homework-gv.hienthuongetic.workers.dev/) |
| `my-homework-hs` | `phong-thi` | [Phòng thi](https://my-homework-hs.hienthuongetic.workers.dev/) |

Kết nối từng Worker với nhánh `main` của cùng repo GitHub. Các lệnh dưới đây chạy từ thư mục gốc của Worker tương ứng.

| Worker | Lệnh deploy |
| --- | --- |
| GV | `npx --yes wrangler@4.102.0 deploy` |
| HS | `npx --yes wrangler@4.102.0 d1 migrations apply DB --remote && npx --yes wrangler@4.102.0 deploy` |

Worker HS dùng binding `DB` đến D1 `my-homework-data`. Wrangler áp dụng các tệp SQL trong `phong-thi/drizzle/` và ghi lại các migration đã chạy. Nếu dùng tài khoản Cloudflare khác, tạo một cơ sở dữ liệu mới và cập nhật `database_id` trong cấu hình HS. Biến build `CLOUDFLARE_WORKERS_SUBDOMAIN` thay được tên miền phụ của tài khoản. Có thể đặt `TEACHER_SITE_ORIGIN` và `STUDENT_SITE_ORIGIN` khi dùng tên miền riêng.

Trong Cloudflare, đặt các giá trị sau dưới dạng secret trên từng Worker.

| Worker | Secret |
| --- | --- |
| GV | `TEACHER_PASSWORD`, `EXAM_SERVICE_CODE` |
| HS | `TEACHER_CODE`, `EXAM_LINK_SECRET` |

Tài khoản GV mặc định là `gv`. `EXAM_SERVICE_CODE` và `TEACHER_CODE` phải giống nhau. `EXAM_LINK_SECRET` là khóa 32 byte biểu diễn bằng 64 ký tự hex. Không đưa các giá trị này vào Git. Nếu muốn dùng lại mã bảo vệ của các link thi đã tạo, cần giữ khóa mã hóa cũ cùng dữ liệu bài thi. Lịch sử trong Netlify Blobs và các đề lưu trong trình duyệt GV cần được chuyển riêng. Giữ site Netlify hoạt động trong lúc xác minh dữ liệu trên Cloudflare.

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

Site GV trên Netlify dùng đăng nhập HTTP Basic qua HTTPS. Site HS mặc định lưu SQLite trong Netlify Blobs, dùng ghi có điều kiện để tránh ghi đè khi nộp đồng thời. Bộ từ, link học và tiến độ dùng một kho SQLite riêng. Nếu đặt biến D1 riêng, áp dụng các tệp SQL trong `phong-thi/drizzle/` một lần theo thứ tự số bằng Cloudflare dashboard hoặc Wrangler. Đấu nối Firestore là tùy chọn.

Bản dựng Netlify tạo nội dung phục vụ bởi Functions trong `netlify/app.mjs`. Thư mục publish chỉ có tệp tĩnh công khai `robots.txt`. Không đưa thông tin đăng nhập, khóa mã hóa, khóa JSON hoặc dữ liệu học sinh vào repo.

Hai site đang chạy trên ChatGPT Sites tiếp tục dùng cấu hình riêng của chúng. GitHub chỉ lưu mã nguồn. Đề và link đã tạo có thể nằm trong dữ liệu trình duyệt của GV, bài nộp cũ hiện nằm trong D1 của bản đang chạy. Chuyển sang miền Netlify hoặc D1 mới không tự chuyển dữ liệu cũ. Kiểm tra luồng GV → tạo link → HS nộp → GV xem kết quả với một đề mẫu trước khi chuyển học sinh sang miền mới.

Tham khảo [Netlify monorepos](https://docs.netlify.com/build/configure-builds/monorepos/) và [Cloudflare D1 API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/).
