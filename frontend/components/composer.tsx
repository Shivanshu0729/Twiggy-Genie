import { Sprout } from "./mark";
import { Mic, ArrowUp, Volume2, VolumeX } from "lucide-react";
import { useState, useRef } from "react";
type Recognition = {
  start: () => void;
  stop: () => void;
  lang: string;
  onerror: () => void;
  onend: () => void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
};
type Browser = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function Composer({
  send,
  busy,
  fail,
  voice,
  toggle,
}: {
  send: (s: string) => void;
  busy: boolean;
  fail: (s: string) => void;
  voice: boolean;
  toggle: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  function dictate() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Api =
      (window as Browser).SpeechRecognition ||
      (window as Browser).webkitSpeechRecognition;
    if (!Api) {
      fail(
        "Voice input isn’t available in this browser. You can type your request.",
      );
      return;
    }
    const rec = new Api();
    recognition.current = rec;
    rec.lang = "en-IN";
    rec.onresult = (e) => setDraft(e.results[0][0].transcript);
    rec.onerror = () =>
      fail("Couldn’t hear you. Check microphone access or type your request.");
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }
  return (
    <footer className="composer">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && draft.trim()) {
            send(draft.trim());
            setDraft("");
          }
        }}
      >
        <Sprout size={23} />
        <input
          aria-label="Message Genie"
          maxLength={900}
          placeholder={listening ? "Listening…" : "Ask Genie what to eat…"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="button"
          onClick={toggle}
          className="round audio"
          aria-label="Spoken replies"
          aria-pressed={voice}
        >
          {voice ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        <button
          type="button"
          aria-label="Voice input"
          aria-pressed={listening}
          className="round"
          onClick={dictate}
        >
          <Mic size={21} />
        </button>
        <button
          disabled={busy || !draft.trim()}
          aria-label="Send"
          className="send"
        >
          <ArrowUp size={21} strokeWidth={2.5} />
        </button>
      </form>
      <p>Genie always asks before placing your order.</p>
    </footer>
  );
}
