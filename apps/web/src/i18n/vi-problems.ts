// Vietnamese strings of en-problems.ts; same keys.
export const viProblems = {
  "problems.error": "Lỗi",
  "problems.warning": "Cảnh báo",
  "problems.errors.head": "Lỗi ({n}): phải sửa thì chương trình mới chạy được",
  "problems.warnings.head": "Cảnh báo ({n}): không phải lỗi, chương trình vẫn chạy được",
  "problems.warnings.note": "Đây là gợi ý để chương trình chạy ổn định hơn. Bạn có thể để nguyên.",
  "problems.error.hover": "Lỗi, phải sửa thì chương trình mới chạy được",
  "problems.warning.hover": "Cảnh báo, không phải lỗi: chương trình vẫn chạy được",
  "problems.fix": "Cách sửa: {fix}",
  "problems.points": "{fix} (+{n} điểm)",
  "problems.GLT-W0301":
    "`lots(...)` đặt cùng một khối lượng cho mọi tài khoản, nên lệnh không tự co giãn theo số vốn, và mỗi sàn có thể quy định 1 lot khác nhau.",
  "problems.GLT-W0301.fix":
    "Dùng `equity_pct(10%)` (10% vốn mỗi lệnh), hoặc `risk_pct(1%)` khi lệnh có cắt lỗ `sl`. Số 10% và 1% là ví dụ.",
  "problems.GLT-W0311": "`expiry` không có tác dụng với lệnh thị trường, vì lệnh này khớp ngay.",
  "problems.GLT-W0311.fix": "Bỏ `expiry`, hoặc chuyển sang lệnh chờ.",
  "problems.GLT-W0601":
    "Vòng lặp `while` này không thấy điều kiện dừng, nên có thể chạy tới khi chạm giới hạn số bước.",
  "problems.GLT-W0601.fix": "Thêm điều kiện dừng, hoặc dùng `for`.",
  "problems.GLT-W0611":
    "`high` hoặc `low` ở đây không phải giá cao nhất hay thấp nhất của nến, nên nến có thể vẽ sai.",
  "problems.GLT-W0611.fix": "Kiểm tra lại giá trị `high` và `low`.",
  "problems.GLT-W0801":
    "Điều kiện vào lệnh so `bar_index` với một số cố định, nên kết quả đổi theo lượng nến được tải.",
  "problems.GLT-W0801.fix": "So sánh khoảng cách, ví dụ `bar_index - ...`.",
  "problems.GLT-W0802": "Tên mã này là tên riêng của một sàn, sàn khác có thể đặt tên khác.",
  "problems.GLT-W0802.fix": "Dùng tên chung bắt đầu bằng `TG:`.",
  "problems.GLT-W0803": "Chưa ghi múi giờ, nên giờ giao dịch có thể lệch giữa các sàn.",
  "problems.GLT-W0803.fix": 'Thêm `tz`, ví dụ `tz = "America/New_York"`.',
  "problems.GLT-W0804":
    "Điều kiện vào lệnh đọc `account.mode`, nên bot có thể chạy khác nhau giữa backtest, tài khoản giấy và chạy thật.",
  "problems.GLT-W0804.fix": "Bỏ `account.mode` khỏi điều kiện.",
  "problems.GLT-W0806":
    "Nội dung `alert` này giống một lệnh giao dịch, nhưng `alert` chỉ gửi thông báo, không đặt lệnh.",
  "problems.GLT-W0806.fix": "Dùng `trade.*` để đặt lệnh.",
  "problems.GLT-W1101":
    "Bot được {score}/100 điểm về độ dễ chuyển sang sàn hay tài khoản khác. Điểm này không nói lãi hay lỗ.",
  "problems.GLT-W1101.fix": "{fixes}",
  "problems.score.risk_sizing":
    "đặt khối lượng bằng `equity_pct(...)` hoặc `risk_pct(...)` thay cho `lots(...)`",
  "problems.score.data_driven_sl_tp":
    "tính `sl` và `tp` từ dữ liệu giá, ví dụ `dist.*(...)`, thay vì ghi một mức giá cố định",
  "problems.score.canonical_symbols": "dùng tên mã bắt đầu bằng `TG:`",
  "problems.score.explicit_time_zones": "thêm `tz` ở mọi chỗ đọc giờ hoặc ngày",
  "problems.score.slippage_and_risk_block": "thêm khối `risk { ... }` có `max_slippage`",
  "problems.score.no_compat": "thay `use compat.*` bằng hàm gốc của Glot",
};
