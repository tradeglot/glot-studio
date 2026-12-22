// Vietnamese strings for the chart drawing tools; same keys as `en-drawings.ts`.
import type { enDrawings } from "./en-drawings";

export const viDrawings: Record<keyof typeof enDrawings, string> = {
  "draw.rail": "Công cụ vẽ",
  "draw.hline": "Đường ngang",
  "draw.trend": "Đường xu hướng",
  "draw.rect": "Hình chữ nhật",
  "draw.measure": "Đo (không lưu)",
  "draw.magnet": "Nam châm: bám vào giá mở, cao, thấp hoặc đóng",
  "draw.extend": "Kéo dài đường xu hướng đang chọn sang phải",
  "draw.delete": "Xóa hình vẽ đang chọn (Delete)",
  "draw.clear": "Xóa mọi hình vẽ",
  "draw.clearConfirm": "Xóa cả {n} hình vẽ trên {symbol}? Không thể hoàn tác.",
  "draw.hint": "Bấm và kéo trên biểu đồ; Esc để hủy.",
  "draw.measureText": "{change} ({pct}%) · {bars} nến",
  "draw.measureTextNoPct": "{change} · {bars} nến",
  "draw.added": "Đã thêm {tool}. Phím Delete để xóa.",
  "draw.removed": "Đã xóa hình vẽ.",
  "draw.cleared": "Đã xóa mọi hình vẽ.",
};
