import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

export default function AnswerInput({ value, onChange, disabled }) {
  const recognitionRef = useRef(null);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [listening, setListening] = useState(false);
  const supported = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const toggleVoice = () => {
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    if (!supported) { setVoiceStatus('Speech recognition is not supported in this browser. You can type your answer instead.'); return; }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    const startingText = value;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0].transcript).join(' ');
      onChange(`${startingText}${startingText && transcript ? ' ' : ''}${transcript}`);
    };
    recognition.onerror = (event) => { setVoiceStatus(event.error === 'not-allowed' ? 'Microphone permission was denied. Check your browser permissions or type your answer.' : `Speech recognition stopped (${event.error}). You can continue by typing.`); setListening(false); };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try { recognition.start(); setListening(true); setVoiceStatus('Listening. Your browser will transcribe speech into the answer field.'); }
    catch { setVoiceStatus('Could not start speech recognition. Check microphone permissions and try again.'); setListening(false); }
  };

  return <div className="iv-answer-wrap">
    <label className="iv-label" htmlFor="interview-answer">Your answer</label>
    <textarea id="interview-answer" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} placeholder="Structure your thoughts, then write your answer here…" rows={7} />
    <div className="iv-answer-footer">
      <span className="iv-muted">{value.trim() ? value.trim().split(/\s+/).length : 0} words</span>
      <button className={`iv-voice-button ${listening ? 'is-listening' : ''}`} type="button" onClick={toggleVoice} disabled={disabled} aria-pressed={listening} title={supported ? 'Use browser speech recognition' : 'Speech recognition unavailable'}>
        {listening ? <Square size={15} /> : <Mic size={15} />}{listening ? 'Stop listening' : 'Answer by voice'}
      </button>
    </div>
    {voiceStatus && <p className="iv-voice-status" role="status">{voiceStatus}</p>}
  </div>;
}
