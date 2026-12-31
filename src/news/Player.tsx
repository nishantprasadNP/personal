import { useCallback, useEffect, useRef, useState } from "react";
import type { NewsBrief } from "../../shared/studyTypes.ts";
import { Speakers } from "./Speakers.tsx";

/** English voices already on this device, so the text is never sent to a voice service. Indian English first. */
function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const read = () => setVoices(synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en") && v.localService)
      .sort((a, b) => Number(b.lang.endsWith("IN")) - Number(a.lang.endsWith("IN"))));
    read();
    synth.addEventListener?.("voiceschanged", read);
    return () => synth.removeEventListener?.("voiceschanged", read);
  }, []);
  return voices;
}

/** Starts only when Play is pressed. Without a voice, the captions move on at reading speed. */
export function Player({ brief }: { brief: NewsBrief }) {
  const voices = useVoices();
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [transcript, setTranscript] = useState(false);
  const run = useRef(0); // a late callback from an older run is ignored
  const { turns } = brief;
  const turn = turns[Math.min(at, turns.length - 1)];

  const stop = useCallback(() => { run.current++; window.speechSynthesis?.cancel(); setPlaying(false); }, []);
  const play = (from: number) => {
    window.speechSynthesis?.cancel();
    const mine = ++run.current;
    const say = (i: number) => {
      if (mine !== run.current) return;
      if (i >= turns.length) return setPlaying(false);
      setAt(i);
      setPlaying(true);
      const next = () => say(i + 1);
      const voice = voices[turns[i].speaker === "Asha" ? 0 : Math.min(1, voices.length - 1)];
      if (!voice) return void window.setTimeout(next, 1200 + turns[i].text.split(" ").length * 330);
      const u = new SpeechSynthesisUtterance(turns[i].text);
      u.voice = voice;
      u.lang = voice.lang;
      u.pitch = turns[i].speaker === "Asha" ? 1.15 : 0.9; // still two speakers with a single voice
      u.onend = next;
      u.onerror = () => { if (mine === run.current) { stop(); setTranscript(true); } };
      window.speechSynthesis.speak(u);
    };
    say(from);
  };

  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && stop();
    document.addEventListener("visibilitychange", hidden);
    return () => { document.removeEventListener("visibilitychange", hidden); stop(); };
  }, [stop, brief]);

  return (
    <div className="player">
      <Speakers active={turn.speaker} moving={playing} />
      <p className="kicker">{turn.speaker} / captions {voices.length === 0 && <span className="tag tag-pending">Captions only</span>}</p>
      <p className="caption">{turn.text}</p>
      <div className="bar" role="progressbar" aria-label="Lines heard" aria-valuemin={0} aria-valuemax={turns.length} aria-valuenow={at + 1}><span style={{ width: `${((at + 1) / turns.length) * 100}%` }} /></div>
      <div className="q-actions">
        <button type="button" className="btn btn-lg" onClick={() => (playing ? stop() : play(at === turns.length - 1 ? 0 : at))}>{playing ? "Pause" : "Play"}</button>
        <button type="button" className="btn btn-quiet" onClick={() => play(0)}>Replay</button>
        <button type="button" className="btn btn-quiet" aria-expanded={transcript} onClick={() => setTranscript(!transcript)}>{transcript ? "Hide transcript" : "Show transcript"}</button>
      </div>
      {transcript && <dl className="transcript" aria-label="Transcript">{turns.map((t, i) => <div key={i} className={i === at ? "is-now" : ""}><dt>{t.speaker}</dt><dd>{t.text}</dd></div>)}</dl>}
    </div>
  );
}
