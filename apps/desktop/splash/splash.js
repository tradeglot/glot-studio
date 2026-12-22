// First page of the desktop app: opens the Studio when its server answers, else says so and waits
// for a press or for the network to come back. The address comes from the shell (src/main.rs).
const vi = (navigator.language || "").toLowerCase().startsWith("vi");
const TEXT = vi
  ? {
      opening: "Đang mở Studio…",
      offline: "Chưa kết nối được TradeGlot. App cần mạng để mở. Hãy kiểm tra mạng rồi thử lại.",
      retry: "Thử lại",
    }
  : {
      opening: "Opening the Studio…",
      offline:
        "TradeGlot cannot be reached. The app needs a connection to open. Check your network, then try again.",
      retry: "Try again",
    };
const message = document.querySelector("#message");
const retry = document.querySelector("#retry");
const studio = window.__GLOT_DESKTOP__.studio;
document.documentElement.lang = vi ? "vi" : "en";
retry.textContent = TEXT.retry;

let busy = false;
async function open() {
  if (busy) return;
  busy = true;
  retry.hidden = true;
  message.textContent = TEXT.opening;
  try {
    // The answer itself is not readable from here; that one came is enough.
    await fetch(studio, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(15000) });
    location.replace(studio);
  } catch {
    message.textContent = TEXT.offline;
    retry.hidden = false;
  }
  busy = false;
}

retry.addEventListener("click", () => void open());
window.addEventListener("online", () => void open());
void open();
