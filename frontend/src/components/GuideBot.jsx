import { useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, Languages, MessageCircle, Mic, RotateCcw, Send, Volume2, VolumeX, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from '../i18n/LanguageContext';
import api, { extractApiError } from '../api/axios';

const VOICE_BY_LANG = {
  en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', ar: 'ar-SA', ur: 'ur-PK', hi: 'hi-IN',
  pt: 'pt-PT', it: 'it-IT', ru: 'ru-RU', nl: 'nl-NL', tr: 'tr-TR', pl: 'pl-PL', ja: 'ja-JP',
  ko: 'ko-KR', zh: 'zh-CN', vi: 'vi-VN', id: 'id-ID', th: 'th-TH', he: 'he-IL', fa: 'fa-IR',
};

const WELCOME_MESSAGE = 'Hi! I’m Morrow Guide. Ask me anything about creating posts, AI Image Studio, connecting social accounts, scheduling, or fixing an error.';

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function renderInline(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function renderFormattedMessage(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    if (ordered) {
      const items = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(/^\d+[.)]\s+(.+)$/);
        if (!match) break;
        items.push(match[1]);
        index += 1;
      }
      blocks.push(
        <ol className="guidebot-steps" key={`steps-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}><span className="guidebot-step-number">{itemIndex + 1}</span><span>{renderInline(item)}</span></li>
          ))}
        </ol>,
      );
      continue;
    }
    if (bullet) {
      const items = [];
      while (index < lines.length) {
        const match = lines[index].trim().match(/^[-*•]\s+(.+)$/);
        if (!match) break;
        items.push(match[1]);
        index += 1;
      }
      blocks.push(
        <ul className="guidebot-bullets" key={`bullets-${index}`}>
          {items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}
        </ul>,
      );
      continue;
    }

    blocks.push(<p key={`paragraph-${index}`}>{renderInline(line)}</p>);
    index += 1;
  }
  return blocks;
}

function speechText(text) {
  return text
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/gm, '')
    .replace(/\*\*|__|[*_~`]/g, '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D]/gu, '')
    .replace(/#/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function GuideBot() {
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechLanguage, setSpeechLanguage] = useState(language === 'ur' ? 'ur' : 'en');
  const [speechError, setSpeechError] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const bodyRef = useRef(null);
  const requestRef = useRef(null);
  const recognitionRef = useRef(null);
  const shouldSubmitRecognitionRef = useRef(false);
  const recognizedTextRef = useRef('');
  const copyTimerRef = useRef(null);
  const voiceOnRef = useRef(false);
  const voicesRef = useRef([]);
  const speechSequenceRef = useRef(0);
  const messageIdRef = useRef(0);
  const lastBotTextRef = useRef('');
  const welcomeTimeRef = useRef(formatTime(Date.now()));
  const voiceLang = speechLanguage === 'ur' ? 'ur-PK' : VOICE_BY_LANG[language] || 'en-US';

  const newMessage = (role, text) => ({
    id: ++messageIdRef.current,
    role,
    text,
    sentAt: Date.now(),
  });

  const cancelSpeech = () => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* Ignore unsupported browser speech APIs. */
    }
  };

  const stopPlayback = () => {
    speechSequenceRef.current += 1;
    cancelSpeech();
    setSpeakingMessageId(null);
  };

  const selectVoice = (voices, lang) => {
    const prefix = lang.split('-')[0].toLowerCase();
    const matchingVoices = voices.filter((voice) => (voice.lang || '').toLowerCase().startsWith(prefix));
    const score = (voice) => (
      (voice.lang?.toLowerCase() === lang.toLowerCase() ? 8 : 0)
      + (voice.localService ? 2 : 0)
      + (voice.default ? 1 : 0)
      + (/\b(natural|neural|premium|enhanced|google|microsoft|samantha)\b/i.test(voice.name) ? 3 : 0)
    );
    return matchingVoices.sort((a, b) => score(b) - score(a))[0] || voices.find((voice) => voice.default) || null;
  };

  const speak = (text, messageId) => {
    const clean = speechText(text);
    if (!clean) {
      setSpeakingMessageId(null);
      return;
    }
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      setSpeechError('Voice playback is not supported in this browser.');
      return;
    }
    try {
      const sequence = speechSequenceRef.current + 1;
      speechSequenceRef.current = sequence;
      cancelSpeech();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = voiceLang;
      utterance.rate = 1.02;
      utterance.pitch = 1.05;
      const availableVoices = window.speechSynthesis.getVoices();
      if (availableVoices.length) voicesRef.current = availableVoices;
      const voice = selectVoice(voicesRef.current, voiceLang);
      if (voice) utterance.voice = voice;
      utterance.onend = () => {
        if (speechSequenceRef.current === sequence) setSpeakingMessageId(null);
      };
      utterance.onerror = () => {
        if (speechSequenceRef.current === sequence) setSpeakingMessageId(null);
      };
      setSpeakingMessageId(messageId);
      window.speechSynthesis.speak(utterance);
      setSpeechError('');
    } catch (error) {
      console.error('[GuideBot] speechSynthesis failed:', error);
      setSpeakingMessageId(null);
      setSpeechError('Voice playback could not start. Please try again.');
    }
  };

  const stopListening = (discard = true) => {
    if (discard) shouldSubmitRecognitionRef.current = false;
    const recognition = recognitionRef.current;
    setListening(false);
    if (discard) recognitionRef.current = null;
    if (recognition) {
      try {
        if (discard) recognition.abort();
        else recognition.stop();
      } catch {
        if (discard) recognition.stop();
      }
    }
  };

  const send = async (text, fromVoice = false) => {
    const clean = (text || '').trim();
    if (!clean || typing) return;
    if (recognitionRef.current) stopListening();
    if (!fromVoice) stopPlayback();

    const history = messages.slice(-12).map((message) => ({
      role: message.role === 'user' ? 'user' : 'assistant',
      content: message.text,
    }));
    setMessages((previous) => [...previous, newMessage('user', clean)]);
    setInput('');
    setTyping(true);

    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const { data } = await api.post(
        '/guide-chat',
        { message: clean, history },
        { signal: controller.signal, timeout: 35000 },
      );
      const answer = typeof data.reply === 'string' ? data.reply.trim() : '';
      if (!answer) throw new Error('The guide returned an empty reply.');
      lastBotTextRef.current = answer;
      const reply = newMessage('bot', answer);
      setMessages((previous) => [...previous, reply]);
      if (voiceOnRef.current) speak(answer, reply.id);
    } catch (error) {
      if (!controller.signal.aborted) {
        const detail = extractApiError(error, 'Please try again in a moment.');
        const answer = `I couldn't get a reply just now. ${detail}`;
        lastBotTextRef.current = answer;
        const reply = newMessage('bot', answer);
        setMessages((previous) => [...previous, reply]);
        if (voiceOnRef.current) speak(answer, reply.id);
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setTyping(false);
      }
    }
  };

  const clearChat = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    stopListening();
    stopPlayback();
    setMessages([]);
    setInput('');
    setTyping(false);
    lastBotTextRef.current = '';
    setCopiedIndex(null);
    setSpeechError('');
  };

  const toggleVoice = () => {
    if (voiceOnRef.current) {
      voiceOnRef.current = false;
      setVoiceOn(false);
      stopPlayback();
      return;
    }
    voiceOnRef.current = true;
    setVoiceOn(true);
    const latestReply = [...messages].reverse().find((message) => message.role === 'bot');
    speak(latestReply?.text || WELCOME_MESSAGE, latestReply?.id || 'welcome');
  };

  const startListening = () => {
    if (listening || typing || recognitionRef.current) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setSpeechError('Voice input is not supported in this browser. You can still type your message.');
      return;
    }
    setSpeechError('');
    setInput('');
    recognizedTextRef.current = '';
    shouldSubmitRecognitionRef.current = true;

    try {
      const recognition = new Recognition();
      recognitionRef.current = recognition;
      recognition.lang = speechLanguage === 'ur' ? 'ur-PK' : 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.onstart = () => setListening(true);
      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index];
          const phrase = result[0]?.transcript || '';
          if (result.isFinal) finalText += `${phrase} `;
          else interimText += `${phrase} `;
        }
        recognizedTextRef.current = `${finalText}${interimText}`.trim();
        setInput(recognizedTextRef.current);
      };
      recognition.onerror = (event) => {
        const errors = {
          'not-allowed': 'Microphone access is blocked. Allow microphone access in your browser settings.',
          'service-not-allowed': 'Microphone access is blocked. Allow microphone access in your browser settings.',
          'audio-capture': 'No microphone was found. Check your audio input and try again.',
          'no-speech': 'No speech detected. Tap the microphone and try again.',
        };
        if (errors[event.error]) setSpeechError(errors[event.error]);
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        if (!shouldSubmitRecognitionRef.current) return;
        shouldSubmitRecognitionRef.current = false;
        const transcript = recognizedTextRef.current.trim();
        if (transcript) {
          voiceOnRef.current = true;
          setVoiceOn(true);
          setInput('');
          send(transcript, true);
        }
      };
      recognition.start();
    } catch (error) {
      recognitionRef.current = null;
      shouldSubmitRecognitionRef.current = false;
      setListening(false);
      setSpeechError('Could not start the microphone. Check browser permissions and try again.');
      console.error('[GuideBot] speech recognition failed:', error);
    }
  };

  const toggleMessagePlayback = (message) => {
    if (speakingMessageId === message.id) {
      stopPlayback();
      return;
    }
    voiceOnRef.current = true;
    setVoiceOn(true);
    speak(message.text, message.id);
  };

  const unlockSpeech = () => {
    if (!window.speechSynthesis || voiceOnRef.current) return;
    try {
      const silentUtterance = new SpeechSynthesisUtterance(' ');
      silentUtterance.volume = 0;
      window.speechSynthesis.speak(silentUtterance);
    } catch {
      setSpeechError('Voice playback could not be unlocked. Try enabling Voice Replies first.');
    }
  };

  const copyMessage = async (text, index) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedIndex(null), 1400);
    } catch {
      toast.error('Clipboard access is unavailable in this browser.');
    }
  };

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, typing, open]);

  useEffect(() => () => {
    requestRef.current?.abort();
    shouldSubmitRecognitionRef.current = false;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    window.clearTimeout(copyTimerRef.current);
    cancelSpeech();
  }, []);

  useEffect(() => {
    if (!window.speechSynthesis) return undefined;
    const updateVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    updateVoices();
    const supportsVoiceEvents = typeof window.speechSynthesis.addEventListener === 'function';
    const previousHandler = window.speechSynthesis.onvoiceschanged;
    if (supportsVoiceEvents) {
      window.speechSynthesis.addEventListener('voiceschanged', updateVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
    return () => {
      if (supportsVoiceEvents) {
        window.speechSynthesis.removeEventListener('voiceschanged', updateVoices);
      } else if (window.speechSynthesis.onvoiceschanged === updateVoices) {
        window.speechSynthesis.onvoiceschanged = previousHandler || null;
      }
    };
  }, []);

  return (
    <>
      {open && (
        <section className="guidebot-window" aria-label="Morrow Guide chat">
          <header className="guidebot-header">
            <div className="guidebot-avatar" aria-hidden="true"><Bot size={21} strokeWidth={1.8} /></div>
            <div className="guidebot-heading">
              <div className="guidebot-title whitespace-nowrap">Morrow Guide</div>
              <div className="guidebot-status"><span className="guidebot-online-dot" /> Here to help</div>
            </div>
            <button className={`guidebot-icon-btn guidebot-voice ${voiceOn ? 'active' : ''}`} onClick={toggleVoice} title={voiceOn ? 'Turn voice replies off' : 'Turn voice replies on'} aria-label={voiceOn ? 'Turn voice replies off' : 'Turn voice replies on'}>
              {voiceOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
              <span>Voice {voiceOn ? 'On' : 'Off'}</span>
            </button>
            <button className="guidebot-icon-btn guidebot-clear" onClick={clearChat} title="Clear chat" aria-label="Clear chat">
              <RotateCcw size={17} />
            </button>
            <button className="guidebot-icon-btn guidebot-close" onClick={() => { stopListening(); stopPlayback(); setOpen(false); }} aria-label="Close guide">
              <X size={18} />
            </button>
          </header>

          <div className="guidebot-body" ref={bodyRef} aria-live="polite">
            <div className="guidebot-msg bot">
              <span className="guidebot-message-avatar" aria-hidden="true"><Bot size={14} /></span>
              <div className="guidebot-message-content">
                <div className="guidebot-bubble">{renderFormattedMessage(WELCOME_MESSAGE)}</div>
                <div className="guidebot-message-meta">
                  <time>{welcomeTimeRef.current}</time>
                  <button className={`guidebot-playback ${speakingMessageId === 'welcome' ? 'is-speaking' : ''}`} onClick={() => toggleMessagePlayback({ id: 'welcome', text: WELCOME_MESSAGE })} aria-label={speakingMessageId === 'welcome' ? 'Stop speaking welcome message' : 'Read welcome message aloud'} title={speakingMessageId === 'welcome' ? 'Stop audio' : 'Play audio'}>
                    {speakingMessageId === 'welcome' ? <><span className="guidebot-equalizer"><i /><i /><i /></span><span>Stop</span></> : <><Volume2 size={13} /><span>Play</span></>}
                  </button>
                </div>
              </div>
            </div>
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`guidebot-msg ${message.role}`}>
                <div className="guidebot-message-wrap">
                  {message.role === 'bot' && <span className="guidebot-message-avatar" aria-hidden="true"><Bot size={14} /></span>}
                  <div className="guidebot-message-content">
                    <div className="guidebot-bubble">
                      {message.role === 'bot' ? renderFormattedMessage(message.text) : message.text}
                    </div>
                    {message.role === 'user' && <div className="guidebot-message-meta"><time>{formatTime(message.sentAt)}</time></div>}
                  </div>
                  {message.role === 'bot' && (
                    <div className="guidebot-message-meta">
                      <time>{formatTime(message.sentAt)}</time>
                      <button className={`guidebot-playback ${speakingMessageId === message.id ? 'is-speaking' : ''}`} onClick={() => toggleMessagePlayback(message)} aria-label={speakingMessageId === message.id ? 'Stop speaking this reply' : 'Read this reply aloud'} title={speakingMessageId === message.id ? 'Stop audio' : 'Play audio'}>
                        {speakingMessageId === message.id ? <><span className="guidebot-equalizer"><i /><i /><i /></span><span>Stop</span></> : <><Volume2 size={13} /><span>Play</span></>}
                      </button>
                      <button className="guidebot-copy" onClick={() => copyMessage(message.text, index)} aria-label="Copy response" title="Copy response">
                        {copiedIndex === index ? <Check size={13} /> : <><Copy size={13} /><span>Copy</span></>}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {typing && (
              <div className="guidebot-msg bot">
                <span className="guidebot-message-avatar" aria-hidden="true"><Bot size={14} /></span>
                <div className="guidebot-bubble guidebot-thinking">
                  <span>Morrow Guide is thinking</span>
                  <span className="guidebot-dots" aria-hidden="true"><i /><i /><i /></span>
                </div>
              </div>
            )}
          </div>

          <form
            className="guidebot-input-row"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <div className="guidebot-input-shell">
              <div className="guidebot-language-toggle" role="group" aria-label="Voice & Chat Language: English / Urdu" title="Voice & Chat Language: English / Urdu">
                <Languages size={13} aria-hidden="true" />
                <button
                  type="button"
                  className={`guidebot-language-option ${speechLanguage === 'en' ? 'is-active' : ''}`}
                  onClick={() => setSpeechLanguage('en')}
                  aria-pressed={speechLanguage === 'en'}
                  aria-label="English"
                  disabled={listening}
                >
                  EN
                </button>
                <button
                  type="button"
                  className={`guidebot-language-option ${speechLanguage === 'ur' ? 'is-active' : ''}`}
                  onClick={() => setSpeechLanguage('ur')}
                  aria-pressed={speechLanguage === 'ur'}
                  aria-label="Urdu"
                  disabled={listening}
                >
                  UR
                </button>
              </div>
              <input
                className="guidebot-input"
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={listening
                  ? (speechLanguage === 'ur' ? 'Sun rahi hoon, bolein...' : 'Listening in English...')
                  : (speechLanguage === 'ur' ? 'Urdu ya Roman Urdu mein poochein...' : 'Ask me anything...')}
                aria-label="Message Morrow Guide"
                autoComplete="off"
                spellCheck="true"
              />
              <button
                className={`guidebot-mic ${listening ? 'is-listening' : ''}`}
                type="button"
                aria-pressed={listening}
                onClick={() => {
                  if (listening) stopListening(false);
                  else {
                    stopPlayback();
                    unlockSpeech();
                    startListening();
                  }
                }}
                disabled={typing}
                aria-label={listening ? 'Stop listening' : 'Speak your message'}
                title={listening ? 'Stop listening' : 'Speak your message'}
              >
                {listening ? <span className="guidebot-soundwave" aria-hidden="true"><i /><i /><i /></span> : <Mic size={17} />}
              </button>
              <button className={`guidebot-send ${input.trim() ? 'is-ready' : ''}`} type="submit" disabled={typing || !input.trim()} aria-label="Send message">
                <Send size={17} />
              </button>
            </div>
            {speechError && <p className="guidebot-voice-hint" role="status">{speechError}</p>}
          </form>
        </section>
      )}

      <button
        className={`guidebot-fab ${open ? 'is-open' : ''}`}
        onClick={() => {
          if (open) {
            stopListening();
            stopPlayback();
          }
          setOpen((value) => !value);
        }}
        aria-label={open ? 'Close Morrow Guide' : 'Open Morrow Guide'}
        aria-expanded={open}
        title="Morrow Guide"
      >
        {open ? <X size={23} strokeWidth={1.8} aria-hidden="true" /> : <MessageCircle size={23} strokeWidth={1.8} aria-hidden="true" />}
      </button>
    </>
  );
}

export default GuideBot;
