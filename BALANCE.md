# Báo cáo cân bằng OctopusTCG — vòng 1

Ngày 27/11/2026 · bộ thẻ mẫu 77 thẻ · 10 bộ bài mẫu (5 Giao thức × có/không AI Thế hệ Zero)

**Kết luận:** ở thể thức mặc định Bo3, cả 5 Giao thức đều nằm trong ngưỡng 45–55%, người đi trước thắng 49,9%, không còn trận nào bị kẹt đến hết lượt, và mỗi AI Thế hệ Zero thắng bản sao lỗi của nó 51–58%. Còn lại hai việc chưa đạt: một vài cặp đấu khắc chế nhau tới 65–72%, và Bo5/Bo7 lệch hơn Bo3 một chút.

Mọi con số đều là **thẻ mẫu do agent đặt**, chưa phải thẻ thật của nhóm. Khi nhóm thay bằng 120 thẻ thật, chạy lại đúng quy trình dưới đây.

## Cách test

- **Bot:** `lookahead` — với mỗi nước, thử 3 nước triển vọng nhất, chơi tiếp hết lượt rồi chấm điểm bàn cờ. Bot này thắng bot `smart` 66% và `smart` thắng bot tham lam cũ 55%, nên kết quả đáng tin hơn hẳn lần chạy đầu.
- **Mô phỏng:** mọi cặp bộ bài (kể cả trận gương), đổi người đi trước xen kẽ, Biến cố lật ngẫu nhiên, chạy song song 2 luồng.
- **So Ex với bản sao lỗi:** riêng 200 trận mỗi Giao thức, vì số trận trong mô phỏng tổng quá ít để đo chênh lệch nhỏ.
- **Số vòng chỉnh:** khoảng 20 vòng, tổng hơn 40.000 trận.

## Kết quả cuối

### Bo3 (3.300 trận, seed 11)

| Giao thức | Tỉ lệ thắng | Ex thắng bản sao lỗi (200 trận) |
| --- | --- | --- |
| Xung Kích | 54,5% | 55,0% |
| Xâm Nhập | 52,2% | 57,5% |
| Ẩn Sát | 50,0% | 51,0% |
| Pháo Đài | 47,6% | 53,0% |
| Kỹ Sư | 45,3% | 56,0% |

| Chỉ số | Kết quả | Mục tiêu | Đạt? |
| --- | --- | --- | --- |
| Tỉ lệ thắng mỗi Giao thức | 45,3–54,5% | 45–55% | Đạt |
| Ex thắng bản sao lỗi | 51–57,5% | trên 50%, tối đa 58% | Đạt |
| Người đi trước thắng | 49,9% | 48–52% | Đạt |
| Trận kết thúc vì hết lượt | 0% | dưới 2% | Đạt |
| Cặp đấu lệch nhất | Xâm Nhập > Kỹ Sư 68,8%, Xung Kích > Kỹ Sư 67,5%, Xung Kích > Xâm Nhập 65,4% | 35–65% | Chưa |

### Bo5 và Bo7

| Giao thức | Bo5 (1.100 trận) | Bo7 (770 trận) |
| --- | --- | --- |
| Xung Kích | 52,8% | 53,1% |
| Xâm Nhập | 46,9% | 49,6% |
| Ẩn Sát | 54,4% | 43,3% |
| Pháo Đài | 50,3% | 58,5% |
| Kỹ Sư | 44,7% | 45,1% |

Bo5 gần đạt (Kỹ Sư thiếu 0,3%, nằm trong sai số). Bo7 còn lệch: Pháo Đài mạnh và Ẩn Sát yếu trong trận dài; số trận Bo7 ít nên sai số khoảng ±5%.

## Phát hiện quan trọng

1. **Legend thứ 3 và thứ 4 quyết định Bo5/Bo7.** Bo3 chỉ dùng 2 Legend đầu, nên một bộ cân bằng ở Bo3 có thể lệch nặng ở Bo5. Trước khi chỉnh Legend tier B, Kỹ Sư thắng 76% ở Bo5 vì WRENCH-7 tự hồi máu mỗi lượt. Khi thiết kế, nên coi Legend tier B là "núm chỉnh" cho trận dài.
2. **Kỹ Sư là Giao thức "phân cực":** rất mạnh trước Ẩn Sát (Legend nhiều Thủ, Drone liên tục) nhưng thua Xâm Nhập và Xung Kích (sát thương diện rộng, xuyên sát thương). Đây là nguồn chính của các cặp đấu lệch 65–70%.
3. **Kẹt trận đã hết** nhờ luật chống kẹt (xem dưới): trước đó 3,5–7,5% số trận chạm giới hạn lượt, đúng rủi ro "kẹt Tuyến Drone" đã dự đoán.
4. **Lợi thế đi trước** khoảng 53% đã được bù bằng 1 thẻ cho người đi sau.
5. **Thẻ có tác động lớn nhất** (tỉ lệ thắng khi rút được cao hơn khi không rút được khoảng 20%): Chém Ảnh, Tháp Phản Kích, Gia Cố, Drone Liên Kết MIRA. Đây là những thẻ đáng xem đầu tiên khi làm thẻ thật.

## Luật TẠM agent đã thêm (cần nhóm duyệt)

Hai luật này không có trong thiết kế gốc. Agent thêm vào để cân bằng và để mặc định bật; tắt bằng cách đặt về 0 trong `packages/engine/src/config.ts`.

| Luật | Giá trị | Lý do |
| --- | --- | --- |
| `secondPlayerExtraCards` — người đi sau bốc thêm thẻ đầu trận | 1 | Người đi trước thắng ~53%; sau khi bù còn 49,9% |
| `suddenDeathFromTurn` — từ lượt 40 (đếm cả hai người), đầu mỗi lượt mọi Legend của người đang đi mất 1 Thủ, cứ 4 lượt tăng thêm 1 | 40 | 3,5% số trận bị kẹt; sau khi thêm còn 0%. Trận Bo3 trung bình 24 lượt nên luật này chỉ chạm vào trận kéo dài bất thường |

## Thay đổi chỉ số thẻ (so với bản đầu)

| Thẻ | Tier | Trước | Sau | Ghi chú |
| --- | --- | --- | --- | --- |
| Alucas | Ex | 8/16 | 5/12 | Xung Kích áp đảo (92% ở lần chạy đầu) |
| Alucas-β | S | 5/13 | 5/12 | |
| RAZOR-9 | A | 5/14 | 3/13 | Tăng Công mỗi lần hạ thẻ nên Công gốc thấp |
| BRUTE-2 | B | 4/14 | 4/15 | Chỉnh cho Bo5 |
| Drone Phá Rào | D | 2/2 | 2/1 | |
| Mũi Nhọn | C | 3/3 | 2/2 | |
| Bão Đạn | B | Tương thích +1 sát thương | Tương thích bốc 1 | Quá mạnh trước Kỹ Sư |
| Hi | Ex | 7/9 | 6/15 | "Lộ diện" nhận gấp đôi sát thương khiến 9 Thủ chết quá nhanh |
| Hi//echo | S | 5/9 | 4/12 | |
| KAEL-07 | A | 5/14 | 5/16 | |
| SHADE-3 | B | 4/13 | 5/14 | |
| Drone Ẩn Hình | D | 2/2 | 2/3 | |
| Sát Thủ Đêm | C | 3/2 | 4/3 | |
| T3 | Ex | 3/24 | 3/16 | |
| BASTION-5 | A | 3/18 | 3/16 | |
| WALL-1 | B | 3/17 | 4/17 | Chỉnh cho Bo5/Bo7 |
| Khiên Di Động | D | 1/5 | 1/4 | |
| Tháp Phản Kích | C | 2/5 | 2/4 | |
| Giáp Vảy Rồng | C | +3 Thủ, phản sát thương | +3 Thủ | Phản sát thương xếp chồng khiến Xung Kích thua 80% |
| code34 | Ex | 4/13 | 5/14 | |
| code34_copy | S | 3/11 | 4/14 | |
| GLITCH-6 | A | 4/14 | 3/15 | |
| PROXY-4 | B | 4/13 | 4/16 | Chỉnh cho Bo5 |
| Bot Dò Mạng | F | 1/2 | 1/3 | |
| Beso | Ex | 0/22 | 0/19 | |
| Beso Mk.II | S | 0/18, tạo Drone 1/1 | 0/19, tạo Drone Beso | Bản sao lỗi quá yếu (Beso thắng 95%) |
| MIRA-3 | A | 3/17 | 6/17 | Kỹ Sư thiếu sát thương |
| WRENCH-7 | B | 3/15, hồi 2 Thủ mỗi lượt | 4/15, bỏ hồi máu | Khiến Kỹ Sư thắng 76% ở Bo5 |
| Robot Phụ Việc | F | 1/2 | 1/3 | |
| Drone Sửa Chữa | D | 1/3 | 2/3 | |
| Xưởng Mini | C | 2/3 | 3/3 | |
| Drone Liên Kết MIRA | B | MIRA +1 Công | MIRA +2 Công | |
| Drone Beso (token) | — | 2/2 | 1/3 | Bền hơn trước sát thương diện rộng, bớt sát thương |
| Drone Lắp Ráp (token) | — | 1/1 | 1/2 | |

## Việc nên làm tiếp

1. **Thay thẻ mẫu bằng 120 thẻ thật** của nhóm (giá Nguồn + chỉ số), rồi chạy lại quy trình này.
2. **Giảm cặp đấu khắc chế:** cho Kỹ Sư một lá chống sát thương diện rộng, và cho Ẩn Sát một lá xử lý Legend nhiều Thủ.
3. **Bot mạnh hơn (ISMCTS):** bot hiện tại vẫn chơi chưa giỏi các bộ cần tính xa. Kết quả nên được kiểm lại bằng người chơi thật.
4. **Ex "mạnh nhất":** hiện mỗi AI Thế hệ Zero chỉ hơn bản sao lỗi của nó 1–7,5%, đúng mức an toàn. Nếu nhóm muốn Ex nổi bật hơn, nâng trần lên 60–62% và chạy lại.

## Chạy lại

```bash
pnpm sim --bot lookahead --games 60                         # Bo3, mọi cặp bộ bài (~3 phút trên máy 2 nhân)
pnpm sim --bot lookahead --games 20 --format bo5
pnpm sim --bot lookahead --games 200 --decks xk_ex,xk_noex  # đo riêng Ex với bản sao lỗi
```

Kết quả ghi vào `out/` (`report-latest.txt`, `summary-latest.json`, `cards-latest.csv`).
