# SpeakFlow — Personal English Partner (PWA cho iPhone)

Ứng dụng web cá nhân hóa (PWA) giúp luyện **từ vựng sống**, **phản xạ bật câu (Việt → Anh)** và **hội thoại có AI Partner chủ động gợi mở** — thiết kế tối ưu cho **iPhone**.

## Tính năng chính
- **Tab Partner:** Trò chuyện theo bối cảnh, hỗ trợ **chêm tiếng Việt khi bí từ** (Code-Switching Rescue), sửa lỗi dùng từ gọn nhẹ, thả **Native Drop** (slang/idiom bản xứ) định kỳ, nút 💡 gợi ý ý tưởng, **Ask Pro** & **Tổng kết Pro** (hỗ trợ cả Gemini Pro API lẫn Copy Prompt 0đ sang app Gemini Pro Web).
- **Tab Reflex:** Luyện phản xạ dịch nhanh Việt → Anh (trộn 60% câu mới + 40% câu ép dùng lại từ trong Kho từ Vault), có chế độ đếm ngược **5 giây**.
- **Tab Vault:** Kho từ cá nhân lưu trên máy (IndexedDB), gom tự động từ *Bí từ*, *Upgrade*, *Native Drop*, *Reflex*; hỗ trợ tự thêm từ & luyện phản xạ ngay.
- **Tab Settings:** Cấu hình Dual-Model Gemini (Fast / Pro), giọng đọc Edge Neural TTS (miễn phí) hoặc Gemini TTS, tốc độ nói, gu giao tiếp & backup JSON.

---

## 1. Chạy thử trên máy tính

```bash
npm install
npm run dev
```
Mở `http://localhost:3000`, vào tab **Settings**, dán Gemini API Key (lấy miễn phí tại https://aistudio.google.com/apikey) rồi bấm **Lưu**.

---

## 2. Đưa lên Vercel (miễn phí) để dùng trên iPhone mọi lúc

iPhone bắt buộc trang web phải chạy qua **HTTPS** mới cho phép dùng Microphone. Vercel cung cấp HTTPS miễn phí:

1. Đưa thư mục `english-partner` lên 1 repository **GitHub** (để chế độ **Private** cho riêng tư).
2. Vào https://vercel.com → đăng nhập bằng GitHub → bấm **Add New → Project** → chọn repo `english-partner`.
3. Ở mục **Environment Variables**, thêm:
   - `GEMINI_API_KEY`: mã `AIza...` của bạn (tùy chọn — hoặc nhập trực tiếp trên tab Settings của iPhone).
   - `APP_PASSCODE`: *(khuyên dùng)* 1 mã PIN riêng để chỉ mình bạn mở được web.
   - `GEMINI_PRO_API_KEY`: *(tùy chọn)* API key thứ 2 nếu có tài khoản Gemini Pro API riêng.
4. Bấm **Deploy** và đợi ~1–2 phút → Vercel cấp cho bạn link `https://...vercel.app`.

---

## 3. Cài thành "App" ngoài màn hình chính iPhone

1. Mở link `https://...vercel.app` bằng **Safari** trên iPhone *(lưu ý: dùng Safari, không dùng Chrome)*.
2. Bấm nút **Chia sẻ (Share)** ở thanh dưới cùng (hình ô vuông có mũi tên chỉ lên).
3. Cuộn xuống chọn **Thêm vào MH chính (Add to Home Screen)** → bấm **Thêm (Add)**.

Từ giờ bạn có icon **SpeakFlow** tràn viền ngay ngoài màn hình chính như app thật!
