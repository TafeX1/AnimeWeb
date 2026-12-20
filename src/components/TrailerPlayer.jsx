'use client';

import { useRef, useState } from 'react';
import { useApp } from './AppProviders';

export default function TrailerPlayer({ youtubeId, title }) {
  const { t } = useApp();
  const iframeRef = useRef(null);
  const [isMuted, setIsMuted] = useState(true);

  if (!youtubeId) return null;

  const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(
    youtubeId
  )}?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1`;

  const toggleMute = () => {
    const iframe = iframeRef.current;
    if (iframe?.contentWindow) {
      const command = isMuted ? 'unMute' : 'mute';
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: command, args: [] }),
        '*'
      );
      if (isMuted) {
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*'
        );
      }
    }
    setIsMuted((prev) => !prev);
  };

  return (
    <div className="mini-trailer-card">
      <iframe
        ref={iframeRef}
        className="mini-trailer-frame"
        src={embedUrl}
        title={`${title} — ${t('trailerTitle')}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
      <div className="mini-trailer-controls">
        <span>{t('trailerTitle')}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={toggleMute}>
          {isMuted ? t('trailerUnmute') : t('trailerMute')}
        </button>
      </div>
    </div>
  );
}
