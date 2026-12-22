// Vietnamese strings for the profiler panel; spread into `vi`.
import type { enProfiler } from "./en-profiler";

export const viProfiler: Record<keyof typeof enProfiler, string> = {
  "profiler.run": "Đo hiệu năng",
  "profiler.data": "Dữ liệu giá",
  "profiler.empty":
    "Đo hiệu năng tệp đang mở để xem mỗi nến, mỗi dòng và mỗi hàm tốn bao nhiêu việc.",
  "profiler.running": "Đang đo…",
  "profiler.bars": "Số nến",
  "profiler.p50": "Bước mỗi nến (trung vị)",
  "profiler.p95": "Bước mỗi nến (95%)",
  "profiler.max": "Bước ở nến nặng nhất",
  "profiler.limit": "Tỷ lệ so với giới hạn bước mỗi nến",
  "profiler.limitText":
    "Nến nặng nhất dùng {pct}% giới hạn {limit} bước mỗi nến khi chạy trong trình duyệt.",
  "profiler.spark": "Số bước mỗi nến theo thời gian",
  "profiler.lines": "Các dòng tốn nhiều nhất",
  "profiler.functions": "Hàm",
  "profiler.code": "Mã",
  "profiler.steps": "Bước",
  "profiler.share": "Tỷ lệ",
  "profiler.function": "Hàm",
  "profiler.calls": "Số lần gọi",
  "profiler.note":
    "Bước là số thao tác được đếm, giống nhau trên mọi máy, nên kết quả đo lặp lại chính xác. Thời gian và bộ nhớ chưa được đo.",
};
