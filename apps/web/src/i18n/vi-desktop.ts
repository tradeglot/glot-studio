// Vietnamese strings for the desktop app (desktop/) and where projects are saved; spread into `vi`.
import type { enDesktop } from "./en-desktop";

export const viDesktop: Record<keyof typeof enDesktop, string> = {
  "desktop.title": "App máy tính",
  "desktop.files":
    "Dự án của bạn là các tệp trong {folder}. Bạn có thể mở bằng phần mềm khác; thay đổi sẽ hiện ở đây khi bạn quay lại cửa sổ này.",
  "desktop.showFolder": "Mở thư mục dự án",
  "desktop.openInBrowser": "Mở Studio bằng trình duyệt",
  "desktop.version": "Phiên bản app {version}",
  "desktop.saved": "Đã lưu trên máy này",
  "desktop.saveFailed": "Có tệp chưa lưu được. {reason}",
  "desktop.betaNote":
    "Giao dịch ở đây là giấy; lệnh thật chỉ ký ở trang TradeGlot ID. Dự án của bạn là các tệp trên máy này. Backtest dùng dữ liệu mẫu hoặc dữ liệu nhập vào và không hứa hẹn kết quả tương lai.",
  "desktop.signIn": "Đăng nhập bằng trình duyệt",
  "desktop.signIn.note":
    "Trình duyệt sẽ mở ra. Bạn đăng nhập và cho phép app ở đó, rồi cửa sổ này tự đăng nhập.",
  "desktop.signIn.waiting": "Đang chờ trình duyệt…",
  // The same two facts in a browser.
  "status.saved": "Đã lưu trong trình duyệt",
  "app.status.betaNote":
    "Giao dịch ở đây là giấy; lệnh thật chỉ ký ở trang TradeGlot ID. Dự án chỉ lưu trong trình duyệt này: xóa dữ liệu trang web là mất, hãy tải về tệp cần giữ. Backtest dùng dữ liệu mẫu hoặc dữ liệu bạn nhập và không hứa hẹn kết quả tương lai.",
};
