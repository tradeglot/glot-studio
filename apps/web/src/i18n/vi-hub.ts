// Vietnamese strings for "Connect TradeGlot" in a self-hosted Studio; same keys as en-hub.ts.
import type { enHub } from "./en-hub";

export const viHub: Record<keyof typeof enHub, string> = {
  "hub.partnerName": "Đối tác tín hiệu",
  "hub.title": "Tài khoản TradeGlot",
  "hub.note":
    "Nối tài khoản TradeGlot để xem điểm của đối tác tín hiệu trong Studio này. Bạn đăng nhập trên trang của TradeGlot; mã truy cập được mã hóa trong trình duyệt này và chỉ gọi công cụ chỉ đọc. Hãy liên kết đối tác tín hiệu trong tài khoản TradeGlot trước.",
  "hub.connect": "Nối TradeGlot",
  "hub.disconnect": "Ngắt kết nối",
  "hub.state.off": "Chưa nối.",
  "hub.state.connected": "Đã nối. Điểm của đối tác tín hiệu đã bật.",
  "hub.state.noPartner": "Đã nối, nhưng tài khoản TradeGlot chưa liên kết đối tác tín hiệu.",
  "hub.state.error": "Đã nối trước đây nhưng không tới được TradeGlot. Thử lại hoặc nối lại.",
  "hub.failed": "Đăng nhập chưa xong: {error}",
  "hub.back.connected": "Đã nối TradeGlot.",
  "hub.back.failed": "Đăng nhập TradeGlot chưa xong. Thử lại trong Cài đặt.",
  "market.hidden.connect": "Nối tài khoản TradeGlot trong Cài đặt để xem điểm {partner}.",
  "market.hidden.hubNoPartner":
    "Liên kết đối tác tín hiệu trong tài khoản TradeGlot rồi tải lại trang để xem điểm.",
};
