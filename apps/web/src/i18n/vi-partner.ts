// Vietnamese strings for partner strategy sessions in the Automation section; spread into `vi`.
import type { enPartner } from "./en-partner";

export const viPartner: Record<keyof typeof enPartner, string> = {
  "auto.decider.partner": "Chiến lược đối tác",
  "auto.view.partner": "Chiến lược đối tác {id}",
  "auto.partner.kindNote":
    "tín hiệu từ đối tác đã liên kết; mỗi tín hiệu thành một lệnh nháp trên tài khoản giấy",
  "auto.partner.strategy": "Chiến lược đối tác",
  "auto.partner.choose": "Chọn chiến lược",
  "auto.partner.note":
    "Tín hiệu đối tác là phân tích của bên thứ ba, không phải lời khuyên. Mọi lệnh vẫn qua quy tắc tiền của bạn, và chỉ chọn được khung thời gian mà chiến lược hỗ trợ.",
  "auto.partner.none": "Hiện đối tác chưa có chiến lược nào.",
  "auto.partner.state.loading": "Đang đọc các chiến lược của đối tác…",
  "auto.partner.state.accountsOff":
    "Studio này đang tắt tài khoản nên không dùng được chiến lược đối tác.",
  "auto.partner.state.signedOut": "Đăng nhập để chọn chiến lược đối tác.",
  "auto.partner.state.notLinked": "Hãy liên kết đối tác với tài khoản TradeGlot trước.",
  "auto.partner.state.sharingOff": "Chia sẻ với đối tác đang tắt.",
  "auto.partner.state.rulesOff":
    "Phiên đối tác tính khối lượng lệnh theo quy tắc tiền của bạn, nên cần bật chia sẻ quy tắc tiền với đối tác.",
  "auto.partner.state.error": "Không đọc được các chiến lược của đối tác.",
  "auto.partner.openAccount": "Mở công tắc chia sẻ trong Tài khoản",
  "auto.partner.retry": "Thử lại",
  "auto.partner.mandateNone":
    "Bạn chưa ký giới hạn A3 cho tín hiệu đối tác trên {symbol}, nên chưa thể chạy phiên A3.",
  "auto.problem.strategy": "Hãy chọn một chiến lược đối tác.",
  "auto.partner.err.sharing":
    "Hãy bật chia sẻ quy tắc tiền với đối tác trước; phiên đối tác tính khối lượng lệnh theo quy tắc đó.",
  "auto.partner.err.unknown":
    "Đối tác không còn cung cấp chiến lược này. Hãy chọn chiến lược khác.",
  "auto.partner.err.timeframe": "Chiến lược này không hỗ trợ khung thời gian đó. Hỗ trợ: {tfs}.",
  "auto.partner.err.signals":
    "Không đọc được tín hiệu của đối tác cho mã này nên phiên chưa bắt đầu.",
  "auto.partner.err.unavailable": "Đối tác hiện không phản hồi. Hãy thử lại sau.",
};
