// Vietnamese strings for the trading desk; same keys as `en-desk.ts`.
import type { enDesk } from "./en-desk";

export const viDesk: Record<keyof typeof enDesk, string> = {
  "header.menu": "Menu: thư viện, chia sẻ, cài đặt và mục khác",
  "symbol.command": "Tìm mã hoặc gõ lệnh",
  "trader.section.scan": "Thị trường",
  "trader.section.inbox": "Cảnh báo",
  "trader.empty.scan": "Bảng thị trường và lịch kinh tế sẽ ở đây.",
  "trader.empty.inbox": "Việc cần bạn xử lý và cảnh báo giá của bạn sẽ ở đây.",
  "trader.acct.title": "Tài khoản giấy hôm nay",
  "trader.acct.open": "Lãi/lỗ mở",
  "trader.acct.open.hint": "Lãi hoặc lỗ của các lệnh giấy đang mở theo giá hiện tại",
  "trader.acct.today": "Hôm nay",
  "trader.acct.today.hint": "Vốn giấy thay đổi từ 00:00 UTC, tính cả lệnh đang mở",
  "trader.acct.left": "Còn được lỗ",
  "trader.acct.left.hint":
    "Mức lỗ hôm nay còn cho phép theo luật vốn của bạn. Về 0.00 thì tạm dừng lệnh mới",
  "trader.ticket.lotsCapped":
    "Khối lượng giữ ở mức tối đa của bạn là {lots} lot. Rủi ro đang hiện là rủi ro thật của lệnh này.",
  "trader.ticket.riskRow": "Rủi ro nhanh",
  "trader.ticket.quickRisk": "Đặt khối lượng theo rủi ro",
  "trader.ticket.quickStop": "Đặt cắt lỗ",
  "trader.ticket.quickTarget": "Đặt chốt lời",
  "trader.ticket.stopAtr": "Cắt lỗ cách giá vào {n} ATR (biên độ trung bình 14 nến gần nhất)",
  "trader.ticket.targetR": "{n}R: chốt lời bằng {n} lần khoảng cách tới cắt lỗ",
  "trader.ticket.riskPct": "Rủi ro {n}% vốn",
  "trader.ticket.noAtr": "Chart chưa đủ nến để tính cắt lỗ. Bạn gõ giá cắt lỗ nhé.",
  "trader.ticket.ratio": "1 : {r}",
  "trader.lines.draft.price": "{price} lệnh nháp",
  "trader.lines.draft.sl": "{price} SL nháp",
  "trader.lines.draft.tp": "{price} TP nháp",
  "trader.positions.half": "Nửa",
  "trader.positions.halfOne": "Đóng một nửa {symbol}",
  "trader.positions.even": "Về vốn",
  "trader.positions.evenOne": "Dời cắt lỗ của {symbol} về giá vào (khi đang lãi)",
  "trader.positions.evenDone": "Đã dời cắt lỗ về giá vào {price}",
};
