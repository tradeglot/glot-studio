// Vietnamese strings for code from the chat (`en-saved.ts`); spread into `vi-library.ts`.
import type { enSaved } from "./en-saved";

export const viSaved: Record<keyof typeof enSaved, string> = {
  "saved.title": "Trong dự án này",
  "saved.none": "Chưa có script nào. Hãy lưu mã từ ô chat với trợ lý, hoặc mở một mẫu có sẵn.",
  "saved.published": "Đã đăng",
  "saved.onChart": "{name} đã có trên biểu đồ và trong mục Script của tôi.",
  "saved.strategyOnChart": "{name} đã có trên biểu đồ. Backtest sẽ cho thấy chỗ mua và bán.",
  "saved.backtestFailed": "Backtest của {name} dừng giữa chừng: {error}",
  "saved.hasErrors": "{name} đã được lưu nhưng chưa lên biểu đồ vì mã còn lỗi. {error}",
  "code.label": "Chương trình {name}",
  "code.ok": "Đã kiểm: chạy được",
  "code.check": "Cần xem lại",
  "code.seeChart": "Xem trên biểu đồ",
  "code.save": "Lưu vào thư viện",
  "code.see": "Đã lưu · Xem trong thư viện",
  "code.saved": "Đã lưu. Bạn xem lại ở Thư viện, mục Script của tôi.",
  "code.savedShort": "Chỉ lưu trong lần mở này: cửa sổ này không giữ lại tệp.",
  "code.copy": "Chép mã",
  "code.copied": "Đã chép mã",
  "code.copyFailed": "Trình duyệt không cho chép. Bạn hãy chọn đoạn mã rồi chép tay.",
  "code.failed": "Chưa làm được: {error}",
};
