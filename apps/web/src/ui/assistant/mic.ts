// Mic button (C04, C11): speech to text with the browser's Web Speech API, in the interface
// language. Voice only fills the text box; the person still presses Send or Enter, and an order
// still needs a hold. Hidden where the browser has no speech recognition. While it listens the
// button pulses in the sell color and, given a `status` element, a bar shows "Listening" with a
// seconds counter, moving sound bars and the words heard so far, plus Done.
import { loadTraderPrefs, onTraderPrefs } from "../../trader/trader-prefs";
import { getLang, t } from "../../i18n";
import { h } from "../dom";
import { icon } from "../layout";

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult:
    | ((e: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognizer(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// A microphone.
const MIC = "M9 4a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3";

/** "0:07": seconds since `since`. */
export const elapsed = (since: number, now = Date.now()): string => {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Fills `status` while listening; returns a function that updates the words and the counter. */
function listening(
  status: HTMLElement,
  stop: () => void,
): { words(text: string): void; end(): void } {
  const since = Date.now();
  const time = h("span", { class: "mic-time" }, elapsed(since));
  const heard = h("span", { class: "mic-heard" }, t("assistant.mic.hint"));
  const done = h("button", { type: "button", class: "btn mic-done" }, t("assistant.mic.done"));
  done.addEventListener("click", stop);
  const wave = h(
    "span",
    { class: "mic-wave", "aria-hidden": "true" },
    h("i"),
    h("i"),
    h("i"),
    h("i"),
    h("i"),
  );
  status.replaceChildren(
    h("span", { class: "mic-dot", "aria-hidden": "true" }),
    wave,
    h(
      "span",
      { class: "mic-text" },
      h("strong", {}, t("assistant.mic.listening"), " ", time),
      heard,
    ),
    done,
  );
  status.hidden = false;
  const timer = window.setInterval(() => (time.textContent = elapsed(since)), 250);
  return {
    words: (text) => (heard.textContent = text || t("assistant.mic.hint")),
    end: () => {
      window.clearInterval(timer);
      status.hidden = true;
      status.replaceChildren();
    },
  };
}

/** A 40 px mic button that writes what it hears into `input` (and calls `onText`). */
export function micButton(
  input: HTMLInputElement,
  onText: (text: string) => void = () => {},
  status?: HTMLElement,
): HTMLButtonElement {
  const Ctor = recognizer();
  let live: Recognition | null = null;
  const button = h(
    "button",
    {
      type: "button",
      class: "mic-button",
      "aria-label": t("assistant.mic"),
      title: t("assistant.mic"),
      "aria-pressed": "false",
      hidden: !Ctor || !loadTraderPrefs().voice.draft,
    },
    icon(MIC),
  );
  // "Speak to draft orders" in Trader settings hides the button.
  onTraderPrefs((p) => (button.hidden = !Ctor || !p.voice.draft));
  let shown: { words(text: string): void; end(): void } | null = null;
  const stopped = () => {
    live = null;
    shown?.end();
    shown = null;
    button.setAttribute("aria-pressed", "false");
  };
  button.addEventListener("click", () => {
    if (!Ctor) return;
    if (live) return live.stop();
    const r = new Ctor();
    r.lang = getLang() === "vi" ? "vi-VN" : "en-US";
    r.interimResults = true;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      const text = last?.[0]?.transcript ?? "";
      input.value = text;
      shown?.words(text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      if (last?.isFinal) onText(text);
    };
    r.onerror = () => stopped();
    r.onend = () => stopped();
    live = r;
    button.setAttribute("aria-pressed", "true");
    if (status) shown = listening(status, () => r.stop());
    try {
      r.start();
    } catch {
      stopped();
    }
  });
  return button;
}
