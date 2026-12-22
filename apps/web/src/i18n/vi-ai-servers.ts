// Vietnamese strings for AI servers the user adds; same keys as `en-ai-servers.ts`.
import type { enAiServers } from "./en-ai-servers";

export const viAiServers: Record<keyof typeof enAiServers, string> = {
  "ai.local.url": "Địa chỉ máy chủ",
  "ai.local.badUrl": "Nhập địa chỉ http hoặc https, ví dụ http://localhost:11434/v1.",
  "ai.local.keyOptional": "Khoá API (không bắt buộc)",
  "ai.local.found": "Đã kết nối: máy chủ có {count} mô hình.",
  "ai.local.unreachable":
    "Không kết nối được {url}. Hãy kiểm tra máy chủ đang chạy và cho phép trang này.",
  "ai.local.note":
    "Chạy trên máy tính hoặc máy chủ của bạn: tin nhắn và mã trợ lý đọc chỉ gửi tới địa chỉ này, không gửi tới TradeGlot. Dùng được với mọi máy chủ chuẩn OpenAI (Ollama, LM Studio, vLLM, llama.cpp). Ollama cần cho phép trang này: đặt OLLAMA_ORIGINS thành {origin}. Chọn mô hình hỗ trợ gọi công cụ để sửa mã và chạy backtest.",
  "ai.mcp.title": "Công cụ MCP",
  "ai.mcp.config": "Máy chủ MCP (JSON mcpServers)",
  "ai.mcp.note":
    "Thêm máy chủ MCP cho trợ lý dùng, theo dạng mcpServers quen thuộc với địa chỉ http và header nếu cần. Danh sách được mã hoá trong trình duyệt này và yêu cầu đi thẳng tới từng máy chủ; máy chủ phải cho phép trang này ({origin}). Công cụ có thể đặt lệnh, chuyển tiền, triển khai hay đổi tài khoản sẽ không bao giờ được dùng.",
  "ai.mcp.save": "Lưu và kết nối",
  "ai.mcp.connecting": "Đang kết nối…",
  "ai.mcp.bad": "Không đọc được danh sách: {error}",
  "ai.mcp.count": "{count} công cụ",
  "ai.mcp.ok": "{name}: đã kết nối, {count} công cụ.",
  "ai.mcp.failed": "{name}: chưa kết nối được ({error}).",
  "ai.mcp.refused": "Không dùng: {tools}.",
};
