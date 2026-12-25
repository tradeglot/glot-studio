// Vietnamese strings for the line shown while an AI answer forms; spread into `vi`.
import type { enWait } from "./en-wait";

export const viWait: Record<keyof typeof enWait, string> = {
  "wait.expected": "Thường mất {range}.",
  "wait.seconds": "{low} đến {high} giây",
  "wait.underSeconds": "dưới {high} giây",
  "wait.underMinute": "dưới 1 phút",
  "wait.underMinutes": "dưới {high} phút",
  "wait.minutes": "{low} đến {high} phút",
  "wait.late": "Lâu hơn thường lệ, vẫn đang chờ câu trả lời.",
  "wait.lateStop": "Lâu hơn thường lệ, vẫn đang chờ câu trả lời. Bạn có thể bấm Dừng rồi hỏi lại.",
  "wait.next": "Đang đọc kết quả và nghĩ bước tiếp theo…",
  "wait.retry": "Chưa có câu trả lời, đang hỏi lại model một lần nữa…",
  "ai.unfinished.cut":
    "Câu trả lời bị cắt giữa chừng vì chạm giới hạn độ dài của model. Hãy yêu cầu từng phần nhỏ hơn, hoặc chọn model mạnh hơn ở trên.",
  "ai.unfinished.empty":
    "Model dừng mà chưa viết câu trả lời. Hãy hỏi lại ngắn hơn, hoặc chọn model khác ở trên.",
  "wait.writing": "Đang viết câu trả lời…",
};
