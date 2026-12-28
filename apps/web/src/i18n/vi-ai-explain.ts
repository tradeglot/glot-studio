// What the code the assistant wrote does, above its diff (`ui/ai-explain.ts`), spread into `vi.ts`.
import type { enAiExplain } from "./en-ai-explain";

export const viAiExplain: Record<keyof typeof enAiExplain, string> = {
  "ai.explain.title": "Mã này làm gì",
  "ai.explain.compare":
    "Đọc từ chính mã, không phải lời trợ lý. Bạn hãy so với điều mình đã yêu cầu.",
  "ai.explain.when": "khi:",
  "ai.explain.all": "khi có đủ các điều sau:",
  "ai.explain.unread": "Phần còn để dạng mã là phần chưa kể được bằng lời. Bạn cần tự đọc phần đó.",
};
