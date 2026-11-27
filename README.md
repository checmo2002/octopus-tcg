# OctopusTCG

Lõi luật chơi, bot và trình mô phỏng cân bằng cho **OctopusTCG** — game thẻ bài 2 người của nhóm Octopus, bối cảnh năm 2067 sau Thế chiến III, nơi các Chỉ huy điều khiển AI chiến đấu để sinh tồn.

Đây là **mốc M1** trong lộ trình làm bản game chơi thử: luật chơi chạy được không cần giao diện, bot tự đấu với nhau, và báo cáo tỉ lệ thắng để test cân bằng trước khi in thẻ. Giao diện 2D và đồ họa 3D kiểu TFT sẽ làm ở các mốc sau, dùng lại nguyên lõi này.

## Chạy thử

Cần Node 22+ và pnpm.

```bash
pnpm install
pnpm test          # 15 bài test luật chơi
pnpm validate      # kiểm tra 10 bộ bài mẫu theo Ngân sách Tier
pnpm sim           # cho bot đấu mọi cặp bộ bài, in tỉ lệ thắng
pnpm sim --help    # các tùy chọn: --games, --format bo3|bo5|bo7, --bot greedy|random, --decks, --event
```

Ví dụ: `pnpm sim --games 100 --format bo5 --decks pd_ex,ks_ex` cho 2 bộ đấu 100 trận Bo5. Kết quả chi tiết ghi ra `out/` dạng CSV (mở bằng Excel/Google Sheets).

## Cấu trúc

```
packages/engine   # luật chơi thuần TypeScript, có seed, không phụ thuộc giao diện
  src/types.ts    #   kiểu dữ liệu: thẻ, trạng thái trận, hành động, sự kiện
  src/config.ts   #   "núm vặn" luật: Nguồn, số ô Drone, lượt ra Legend, giới hạn lượt…
  src/engine.ts   #   newGame / legalActions / apply / replay
  src/validate.ts #   kiểm tra bộ bài (số lượng, bản sao, Ngân sách Tier)
packages/cards    # dữ liệu thẻ (data/cards.json) + 10 bộ bài mẫu
packages/bots     # bot ngẫu nhiên, bot tham lam, hàm cho 2 bot đấu một trận
apps/sim          # lệnh mô phỏng cân bằng
```

Luật chơi nằm trọn trong `packages/engine`. Client web, server online và trình mô phỏng đều gọi cùng một engine, nên luật chỉ viết một lần.

## Luật đã có trong engine

- Bo3 / Bo5 / Bo7 = 2 / 3 / 4 Mạng; mỗi Legend là 1 Mạng; Legend chết thì bốc 1 thẻ.
- Legend ra sân ở lượt 1, 5, 10, 15 của mỗi người; sân trống Legend thì Legend kế tiếp ra sớm.
- Tuyến Drone tối đa 5 ô; còn Drone thì không được đánh Legend (trừ thẻ có `bypassDrones`).
- Nguồn bắt đầu 2, +1 mỗi lượt, tối đa 10; người đi trước không bốc ở lượt đầu.
- Tấn công: sát thương = Công, mục tiêu còn sống thì phản đòn; Drone vừa ra sân chưa được đánh.
- Trang bị, Lệnh (có Tương thích theo Giao thức), Drone "Liên kết với" Legend.
- Lõi: lật 3 (đang ít Mạng hơn thì lật 4) ở lượt 5, 10, 15, giữ 1, tối đa 3.
- Biến cố: lật ngẫu nhiên 1 thẻ đầu trận, áp dụng cho cả hai người.
- 5 AI Thế hệ Zero: Alucas (xuyên sát thương), Beso (tạo Drone mỗi lượt), Hi (đánh thẳng Legend), T3 (phản sát thương, khiên Drone), code34 (chiếm Drone).
- Ngân sách Tier 100 điểm (F 0, D 1, C 2, B 3, A 5, S 8, Ex 15), tối đa 1 Ex mỗi bộ.
- Replay: lưu `seed` + chuỗi hành động là phát lại đúng 100%.

## Các giá trị TẠM (chưa chốt)

Những chỗ luật chưa chốt được đặt giá trị tạm, sửa trong `packages/engine/src/config.ts` hoặc `packages/cards/data/cards.json`:

- **Giá Nguồn và chỉ số của từng thẻ** — toàn bộ thẻ mẫu chỉ để chạy thử.
- **Hết bài:** mỗi lần rút từ bộ rỗng, mọi Legend mất sát thương tăng dần 1, 2, 3…
- **Giới hạn lượt:** 60 lượt tổng; hết lượt thì ai nhiều Mạng hơn thắng, rồi tới tổng Thủ Legend.
- **Bài đầu trận:** 5 thẻ, chưa có đổi bài (mulligan).
- **Lệnh:** engine tự chọn người thi triển (ưu tiên đúng Giao thức).

## Kết quả mô phỏng đầu tiên (thẻ mẫu, bot tham lam, Bo3, 1.100 trận)

| Bộ bài | Tỉ lệ thắng |
| --- | --- |
| Xung Kích (có Ex) | 92,8% |
| Pháo Đài (có Ex) | 86,1% |
| Pháo Đài (không Ex) | 75,0% |
| Xung Kích (không Ex) | 68,3% |
| Ẩn Sát (có Ex) | 42,8% |
| Ẩn Sát (không Ex) | 35,0% |
| Xâm Nhập (có Ex) | 34,4% |
| Kỹ Sư (có Ex) | 26,7% |
| Xâm Nhập (không Ex) | 23,3% |
| Kỹ Sư (không Ex) | 15,0% |

Người đi trước thắng 50,4% (đạt mục tiêu 48–52%). 7,5% số trận kết thúc vì hết lượt (mục tiêu dưới 2%) — đúng rủi ro "kẹt Tuyến Drone" đã dự đoán. Chỉ số thẻ mẫu chưa được cân bằng, và bot tham lam chỉ nhìn một nước nên đánh giá thấp các bộ chơi dài hơi như Kỹ Sư; con số trên là để kiểm tra công cụ chạy đúng, chưa phải kết luận về thiết kế.

## Việc tiếp theo

1. Nhóm chốt giá Nguồn + chỉ số 120 thẻ, xuất từ Google Sheets ra `cards.json`.
2. Bot theo Giao thức và bot ISMCTS để kết quả mô phỏng đáng tin hơn.
3. Client web 2D chơi hotseat và xem replay (mốc M3).
4. Online 1v1 qua Colyseus (mốc M5), rồi đồ họa 3D.

---

Bản quyền © Octopus. Mã nguồn công khai để tham khảo; nhóm chưa chọn giấy phép mã nguồn mở.
