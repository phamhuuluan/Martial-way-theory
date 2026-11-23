# BÁO CÁO KIỂM TRA VÀ ĐỐI SOÁT NGÂN HÀNG CÂU HỎI LÝ THUYẾT PHẬT QUANG QUYỀN

- **Ngày thực hiện đối soát & export:** 18/11/2026
- **Cập nhật nội dung:** 23/11/2026 — đưa bản Word đã biên tập của 5 cấp Tự vệ Đai Nâu và Lam Đai 1–4 vào `content/official-bank`, rồi xuất lại đúng 5 file Word tương ứng. Chỉ đổi phương án nhiễu (362 phương án / 121 câu). Câu hỏi, đáp án đúng, lời giải và tổng số câu giữ nguyên.
- **Thư mục xuất file:** `exports/question-bank/`
- **Tổng số file Word (.docx) đã xuất:** **19 file** (tất cả thành công 100%)
- **Tổng số câu hỏi chính thức đã export:** **647 câu hỏi**

---

## 1. Kết quả truy vết nguồn dữ liệu trên Website

Qua kiểm tra toàn bộ mã nguồn (`lib/exam-bank.ts`, `lib/exam-config.ts`, `lib/exam-paper.ts`, `lib/belt-ranks.ts`, `app/exam/official/[rankId]/page.tsx`), hệ thống hiện có **03 tầng dữ liệu câu hỏi** tách biệt:

1. **Ngân hàng thi chính thức (`content/official-bank/*.json` — 647 câu / 19 file):**
   - Được nạp bởi `getExamBank(rankId, 'official')` tại route `/exam/official/[rankId]`.
   - **Đây là bộ ngân hàng câu hỏi chính thức duy nhất khớp chính xác 100% với tổng số 647 câu hỏi và toàn bộ thông số từng cấp đai.**
2. **Ngân hàng ôn luyện (`content/practice-bank/*.json` — 470 câu / 19 file):**
   - Được sinh tự động bởi `scripts/sync-exam-bank.mjs` phục vụ chế độ ôn tập tự do không giới hạn thời gian (`/exam/practice/[rankId]`), không dùng cho kỳ thi chính thức.
3. **Trắc nghiệm cuối bài học (`content/quizzes/*.json` — 300 câu / 19 file):**
   - Phục vụ kiểm tra ngắn sau khi đọc từng bài học lý thuyết MDX (`/world/[belt]/[lessonSlug]`).

> **Kết luận xác minh Mục 18 (Chuẩn Bạch Đai và Bạch Đai):**
> Trong dữ liệu thực tế (`lib/belt-ranks.ts` và `content/official-bank/`), đây là **02 bộ ngân hàng hoàn toàn độc lập**:
> - `content/official-bank/chuan-bach.json` (**Chuẩn Bạch Đai** — bài `white-lesson-01`): **54 câu hỏi** (thi 25 câu / 30 phút) → Xuất ra `18_Chuan_Bach_Dai.docx`.
> - `content/official-bank/bach.json` (**Bạch Đai** — bài `white-lesson-02`): **72 câu hỏi** (thi 25 câu / 30 phút) → Xuất ra `19_Bach_Dai.docx`.
> Tổng số file DOCX xuất ra theo đúng thực tế là **19 file**.

---

## 2. Bảng đối soát số lượng câu hỏi theo từng cấp đai

| STT | Cấp đai | Mã (`rankId`) | File Word xuất ra | Số câu thực tế | Số câu dự kiến | Chênh lệch | Đề thi / Thời gian | Trạng thái |
|---:|---|---|---|---:|---:|---:|---:|---|
| 01 | Tự vệ Đai Nâu (lên Lam 1) | `nau` | `01_Tu_Ve_Dai_Nau_Len_Lam_1.docx` | 34 | 34 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 02 | Lam Đai Nhất Cấp | `lam-1` | `02_Lam_Dai_Nhat_Cap.docx` | 21 | 21 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 03 | Lam Đai Nhị Cấp | `lam-2` | `03_Lam_Dai_Nhi_Cap.docx` | 36 | 36 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 04 | Lam Đai Tam Cấp | `lam-3` | `04_Lam_Dai_Tam_Cap.docx` | 38 | 38 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 05 | Lam Đai Tứ Cấp | `lam-4` | `05_Lam_Dai_Tu_Cap.docx` | 28 | 28 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 06 | Lục Đai Nhất Cấp | `luc-1` | `06_Luc_Dai_Nhat_Cap.docx` | 24 | 24 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 07 | Lục Đai Nhị Cấp | `luc-2` | `07_Luc_Dai_Nhi_Cap.docx` | 20 | 20 | 0 | 15 câu / 20p | Khớp hoàn toàn — Đã xuất OK |
| 08 | Lục Đai Tam Cấp | `luc-3` | `08_Luc_Dai_Tam_Cap.docx` | 21 | 21 | 0 | 20 câu / 25p | Khớp hoàn toàn — Đã xuất OK |
| 09 | Lục Đai Tứ Cấp | `luc-4` | `09_Luc_Dai_Tu_Cap.docx` | 34 | 34 | 0 | 20 câu / 25p | Khớp hoàn toàn — Đã xuất OK |
| 10 | Hồng Đai Nhất Cấp | `hong-1` | `10_Hong_Dai_Nhat_Cap.docx` | 25 | 25 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 11 | Hồng Đai Nhị Cấp | `hong-2` | `11_Hong_Dai_Nhi_Cap.docx` | 25 | 25 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 12 | Hồng Đai Tam Cấp | `hong-3` | `12_Hong_Dai_Tam_Cap.docx` | 25 | 25 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 13 | Hồng Đai Tứ Cấp | `hong-4` | `13_Hong_Dai_Tu_Cap.docx` | 25 | 25 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 14 | Hoàng Đai Nhất Cấp | `hoang-1` | `14_Hoang_Dai_Nhat_Cap.docx` | 50 | 50 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 15 | Hoàng Đai Nhị Cấp | `hoang-2` | `15_Hoang_Dai_Nhi_Cap.docx` | 40 | 40 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 16 | Hoàng Đai Tam Cấp | `hoang-3` | `16_Hoang_Dai_Tam_Cap.docx` | 37 | 37 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 17 | Hoàng Đai Tứ Cấp | `hoang-4` | `17_Hoang_Dai_Tu_Cap.docx` | 38 | 38 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 18 | Chuẩn Bạch Đai | `chuan-bach` | `18_Chuan_Bach_Dai.docx` | 54 | 54 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| 19 | Bạch Đai | `bach` | `19_Bach_Dai.docx` | 72 | 72 | 0 | 25 câu / 30p | Khớp hoàn toàn — Đã xuất OK |
| **Tổng** | **Toàn bộ 19 bộ cấp đai** | — | **19 file `.docx`** | **647** | **647** | **0** | — | **Đạt 100%** |

---

## 3. Thống kê chi tiết theo 06 dạng câu hỏi

| Dạng câu hỏi | Giá trị `type` trong JSON | Số lượng câu | Tỷ trọng | Cấp đai có xuất hiện |
|---|---|---:|---:|---|
| Dạng 1 — Chọn một đáp án đúng | `single` (298) | 298 | 46.06% | `nau` (10), `lam-1` (12), `lam-2` (24), `lam-3` (20), `lam-4` (17), `luc-1` (1), `luc-3` (1), `luc-4` (2), `hong-1` (19), `hong-2` (11), `hong-3` (10), `hong-4` (9), `hoang-1` (29), `hoang-2` (26), `hoang-3` (18), `hoang-4` (28), `chuan-bach` (22), `bach` (39) |
| Dạng 2 — Chọn nhiều đáp án đúng | `multiple` (240) | 240 | 37.09% | `nau` (9), `lam-1` (8), `lam-2` (11), `lam-3` (8), `lam-4` (8), `luc-1` (13), `luc-2` (18), `luc-3` (18), `luc-4` (22), `hong-1` (5), `hong-2` (12), `hong-3` (12), `hong-4` (15), `hoang-1` (6), `hoang-2` (8), `hoang-3` (11), `hoang-4` (9), `chuan-bach` (24), `bach` (23) |
| Dạng 3 — Điền câu thơ Lời thiệu | `poem` (51) | 51 | 7.88% | `lam-3` (10), `lam-4` (3), `luc-1` (10), `luc-2` (2), `luc-3` (2), `luc-4` (10), `hong-1` (1), `hong-2` (1), `hong-3` (1), `hong-4` (1), `hoang-1` (10) |
| Dạng 4 — Tự viết định nghĩa ngắn | `definition` (45) | 45 | 6.96% | `nau` (4), `lam-1` (1), `lam-2` (1), `hong-2` (1), `hong-3` (2), `hoang-1` (4), `hoang-2` (6), `hoang-3` (8), `hoang-4` (1), `chuan-bach` (7), `bach` (10) |
| Dạng 5 — Chọn Đúng / Sai | `truefalse` (11) | 11 | 1.70% | `nau` (11) |
| Dạng 6 — Tình huống ứng xử võ đạo | `scenario` (1), `scenario_single` (1) | 2 | 0.31% | `hoang-1` (1), `chuan-bach` (1) |
| **Tổng cộng** | — | **647** | **100.00%** | **19/19 cấp đai** |

### Phân bố dạng câu hỏi theo từng file Word

| File Word | Chọn 1 (`single`) | Chọn nhiều (`multiple`) | Lời thiệu (`poem`) | Định nghĩa (`definition`) | Đúng/Sai (`truefalse`) | Tình huống (`scenario`) | Tổng |
|---|---:|---:|---:|---:|---:|---:|---:|
| `01_Tu_Ve_Dai_Nau_Len_Lam_1.docx` | 10 | 9 | 0 | 4 | 11 | 0 | **34** |
| `02_Lam_Dai_Nhat_Cap.docx` | 12 | 8 | 0 | 1 | 0 | 0 | **21** |
| `03_Lam_Dai_Nhi_Cap.docx` | 24 | 11 | 0 | 1 | 0 | 0 | **36** |
| `04_Lam_Dai_Tam_Cap.docx` | 20 | 8 | 10 | 0 | 0 | 0 | **38** |
| `05_Lam_Dai_Tu_Cap.docx` | 17 | 8 | 3 | 0 | 0 | 0 | **28** |
| `06_Luc_Dai_Nhat_Cap.docx` | 1 | 13 | 10 | 0 | 0 | 0 | **24** |
| `07_Luc_Dai_Nhi_Cap.docx` | 0 | 18 | 2 | 0 | 0 | 0 | **20** |
| `08_Luc_Dai_Tam_Cap.docx` | 1 | 18 | 2 | 0 | 0 | 0 | **21** |
| `09_Luc_Dai_Tu_Cap.docx` | 2 | 22 | 10 | 0 | 0 | 0 | **34** |
| `10_Hong_Dai_Nhat_Cap.docx` | 19 | 5 | 1 | 0 | 0 | 0 | **25** |
| `11_Hong_Dai_Nhi_Cap.docx` | 11 | 12 | 1 | 1 | 0 | 0 | **25** |
| `12_Hong_Dai_Tam_Cap.docx` | 10 | 12 | 1 | 2 | 0 | 0 | **25** |
| `13_Hong_Dai_Tu_Cap.docx` | 9 | 15 | 1 | 0 | 0 | 0 | **25** |
| `14_Hoang_Dai_Nhat_Cap.docx` | 29 | 6 | 10 | 4 | 0 | 1 | **50** |
| `15_Hoang_Dai_Nhi_Cap.docx` | 26 | 8 | 0 | 6 | 0 | 0 | **40** |
| `16_Hoang_Dai_Tam_Cap.docx` | 18 | 11 | 0 | 8 | 0 | 0 | **37** |
| `17_Hoang_Dai_Tu_Cap.docx` | 28 | 9 | 0 | 1 | 0 | 0 | **38** |
| `18_Chuan_Bach_Dai.docx` | 22 | 24 | 0 | 7 | 0 | 1 | **54** |
| `19_Bach_Dai.docx` | 39 | 23 | 0 | 10 | 0 | 0 | **72** |

---

## 4. Tổng hợp kiểm tra chất lượng dữ liệu & Các điểm bất thường ghi nhận

Theo đúng nguyên tắc **giữ nguyên 100% dữ liệu gốc, không tự ý thêm/xóa/sửa câu hỏi**, dưới đây là toàn bộ kết quả kiểm tra tự động và rà soát chuyên sâu trên 647 câu hỏi:

- **Số cấp đai chưa export thành công:** `0` (19/19 cấp đai đã xuất thành công).
- **Số câu thiếu đáp án (`correctIndex`, `correctIndices`, `blanks`, `sampleAnswer`):** `0` câu.
- **Số câu thiếu phương án lựa chọn hoặc câu thơ không nằm trong word bank:** `0` câu.
- **Số câu trùng lặp `id` hoặc trùng lặp nguyên văn nội dung câu hỏi:** `0` câu.
- **Số câu chứa thẻ HTML / hình ảnh / âm thanh nhúng không đọc được bằng văn bản:** `0` câu.
- **Độ phủ câu lý thuyết gốc (MDX):** `346/346` câu lý thuyết gốc trong 19 bài học đều có mặt đầy đủ trong ngân hàng thi chính thức (không bỏ sót câu gốc nào).

### Các điểm bất thường / lưu ý kỹ thuật đã phát hiện và giữ nguyên gốc:

#### 4.1. Sai lệch tên kiểu câu hỏi (`type: "scenario_single"`) — `1` câu
- `hoang-1` — Câu 08 (`hoang-1-c04-02`): trường `type` đang lưu giá trị `"scenario_single"` thay vì `"scenario"` chuẩn trong `QuizQuestionType`.
  - **Ảnh hưởng kỹ thuật cần lưu ý:** Trong `types/index.ts`, kiểu chuẩn là `"scenario"` (như ở `chuan-bach` Câu 37). Tại `hoang-1` Câu 08 (`hoang-1-c04-02`), giá trị đang là `"scenario_single"`. Khi chạy trên website, `ExamQuestion` vẫn cho chọn 1 đáp án và chấm đúng/sai bình thường vì rơi vào nhánh mặc định, nhưng `randomizeQuestionPresentation` (`lib/quiz-randomize.ts`) không xáo thứ tự phương án của câu này và `formatCorrectAnswer` / `formatSelectedAnswer` trả về chuỗi rỗng ở màn hình xem lại bài thi.
  - **Cách xử lý khi xuất Word:** Trình bày đúng theo **Dạng 6 — Tình huống ứng xử võ đạo**, giữ nguyên toàn bộ nội dung gốc và đính kèm ghi chú kỹ thuật ở dòng tham chiếu cuối câu.

#### 4.2. Câu hỏi `multiple` có tiền tố kép dạng điền chỗ trống — `18` câu
Tại bộ **Chuẩn Bạch Đai** (10 câu: Câu 05, 12, 13, 17, 22, 27, 33, 38, 43, 53) và **Bạch Đai** (08 câu: Câu 02, 12, 17, 23, 27, 41, 56, 71), nội dung câu hỏi có cụm dẫn đề lặp hai lần: *"Chọn tất cả cụm từ điền đúng vào các chỗ trống trong câu sau: Điền vào chỗ trống: ... ______[1] ... ______[2]"* và được cấu hình ở dạng `multiple` (chọn nhiều đáp án bằng ô kiểm `☐`, không phân biệt thứ tự điền vào `[1]`, `[2]`). Toàn bộ 18 câu này được giữ nguyên văn trong file Word để Ban chuyên môn xem xét biên tập lại lời dẫn nếu cần.

#### 4.3. Ngân hàng câu thơ Lời thiệu có trên 26 phương án — `25` câu
- Một số câu `poem` ở `lam-3` (3 câu: 27 phương án), `luc-1` (10 câu: 27 phương án), `luc-4` (10 câu: 27 phương án), `hong-1` (1 câu: 35 phương án), `hong-2` (1 câu: 32 phương án) có tổng số câu thơ lựa chọn lớn hơn 26 chữ cái tiếng Anh.
- **Cách xử lý khi xuất Word:** Đánh nhãn chữ cái mở rộng chuẩn (`A..Z`, sau đó `AA, AB, AC...`) và liệt kê rõ cả chữ cái lẫn nguyên văn câu thơ đúng ứng với từng vị trí `[Chỗ trống (01)]`, `[Chỗ trống (02)]`... để người đọc không thể nhầm lẫn.

#### 4.4. Chuỗi tiếng Việt lưu ở dạng Unicode tổ hợp (NFD) trong JSON gốc — `25` câu
- Gồm các câu `poem` thuộc `luc-1` (Câu 14–23), `luc-2` (Câu 19–20), `luc-3` (Câu 19–20), `luc-4` (Câu 25–34) và `hong-3` (Câu 22) có chứa ký tự dấu thanh tổ hợp NFD (do trích xuất từ tài liệu cũ). Khi xuất sang Word, bộ xuất chuẩn hóa hiển thị về Unicode dựng sẵn NFC (không làm thay đổi bất kỳ chữ hay dấu nào) để phông Times New Roman hiển thị dấu tiếng Việt sắc nét trên cả Microsoft Word và Google Docs.

#### 4.5. Ghi chú giải thích mang tính biên tập ngắn — `3` câu
- `hong-2` — Câu 18 (`hong-2-c14-01`): trường `explanation` đang ghi `"Định nghĩa bám nguyên lời bài."` (đã giữ nguyên trong file Word).
- `hong-3` — Câu 12 (`hong-3-c10-01`): trường `explanation` đang ghi `"Định nghĩa bám nguyên lời bài."` (đã giữ nguyên trong file Word).
- `hong-3` — Câu 18 (`hong-3-c14-01`): trường `explanation` đang ghi `"Định nghĩa bám nguyên lời bài."` (đã giữ nguyên trong file Word).

#### 4.6. Một số lỗi chính tả nhẹ trong dữ liệu gốc (đã giữ nguyên, ghi nhận để Ban chuyên môn rà soát)
- `nau` — Câu 01 (`nau-1-c01-01`), Câu 16 (`nau-1-c01-02`): trường `sourceQuestion` / `explanation` ghi *"6 lời thế"* (chính tả chuẩn: *"6 lời thề"*).
- `nau` — Câu 02 (`nau-1-c02-01`): trường `explanation` lặp chữ *"chùa chùa Phật Quang"*.
- Thứ tự phương án trong JSON gốc: Ở tất cả 298 câu `single`, 2 câu `scenario`/`scenario_single` và 240 câu `multiple`, phương án đúng đang nằm ở các vị trí đầu tiên của mảng `options` (`A`, hoặc `A, B, ...`) vì website thực hiện đảo ngẫu nhiên thứ tự phương án khi thí sinh mở đề thi. Điều này đã được giải thích rõ tại **Phần II** của mỗi file Word.

---

## 5. Hướng dẫn đối chiếu từ dữ liệu gốc sang file Word

- Mỗi câu hỏi trong Phần III của file `.docx` giữ nguyên **thứ tự câu (`Câu 01` → hết)** và hiển thị rõ **Mã câu (`id`)** cùng **Câu lý thuyết gốc (`sourceQuestion`)** ở dòng tham chiếu cuối câu.
- Thứ tự các phương án `A, B, C, D...` trong file Word ánh xạ **1–1 theo đúng thứ tự mảng `options[0], options[1], options[2]...`** trong file `content/official-bank/<rankId>.json`.
- Khi Ban chuyên môn chỉnh sửa nội dung trên file Word và gửi lại, kỹ thuật viên có thể tra cứu chính xác từng câu qua `Mã câu` để cập nhật lại JSON mà không lo lệch câu hỏi hay nhầm phương án.
