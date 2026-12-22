// Vietnamese strings for the trader bar, the Ctrl/Cmd+K symbol search and its Actions section;
// same keys as `en-symbols.ts`.
import type { enSymbols } from "./en-symbols";

export const viSymbols: Record<keyof typeof enSymbols, string> = {
  "symbol.bar": "Mã và khung thời gian",
  "symbol.current": "Mã trên biểu đồ",
  "symbol.noneChosen": "Chưa chọn mã",
  "symbol.search": "Tìm mã",
  "symbol.placeholder": "Mã: BTC, vàng…",
  "symbol.results": "Danh sách mã",
  "symbol.none":
    "Không có mã phù hợp. Danh sách gồm thị trường trực tiếp và các tệp giá của dự án.",
  "symbol.dialog": "Tìm mã",
  "symbol.hint": "↑ ↓ để di chuyển, Enter để mở trên biểu đồ, Esc để đóng.",
  "symbol.timeframe": "Khung thời gian của biểu đồ",
  "symbol.tfLabel": "Khung {tf}",
  "symbol.tfFile": "Tệp giá giữ khung thời gian riêng. Chọn một thị trường trực tiếp để đổi khung.",
  "symbol.source.reference": "Tham chiếu TradeGlot",
  "symbol.source.broker": "Giá MT5 của broker",
  "symbol.source.file": "Tệp dự án",
  "symbol.group.symbols": "Mã",
  "symbol.group.actions": "Thao tác",
  "symbol.action.watch": "Thêm {symbol} vào danh sách theo dõi",
  "symbol.action.alert": "Đặt cảnh báo giá cho {symbol}",
  "symbol.action.hline": "Vẽ đường ngang trên {symbol}",
  "symbol.action.watchFile": "Chỉ thị trường trực tiếp mới thêm được vào danh sách theo dõi.",
  "symbol.hintActions": "Gõ theo dõi, cảnh báo hoặc đường để thao tác với mã đang chọn.",
  "symbol.placeholderCommand": "Tìm mã hoặc gõ lệnh: vàng, bít, múc 0.01 vàng…",
  "symbol.hintCommand":
    'Gõ lệnh như khi bạn nói: "múc 0.01 vàng cắt lỗ 4080" → soạn phiếu, bạn vẫn giữ nút để gửi.',
  "symbol.cmd.draft": "Soạn phiếu: {order}",
} as const;
