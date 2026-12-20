'use client';

import { useRef, useState } from 'react';
import { useApp } from './AppProviders';

export default function TrailerPlayer({ youtubeId, title }) {
  const { t } = useApp();
  const iframeRef = useRef(null);
  const [isMuted, setIsMuted] = useState(true);

  if (!youtubeId) return null;

  const encodedId = encodeURIComponent(youtubeId);
  const embedUrl = `https://www.youtube.com/embed/${encodedId}?autoplay=1&mute=1&playsinline=1&rel=0&controls=0&loop=1&playlist=${encodedId}&enablejsapi=1`;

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
    <section className="trailer-banner-shell" aria-label={`${title} — ${t('trailerTitle')}`}>
      <iframe
        ref={iframeRef}
        className="trailer-banner-frame"
        src={embedUrl}
        title={`${title} — ${t('trailerTitle')}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
      <div className="trailer-banner-scrim" />

      <span className="trailer-banner-badge">{t('trailerTitle')}</span>

      <div className="trailer-banner-controls">
        <button type="button" className="btn btn-secondary btn-sm" onClick={toggleMute}>
          {isMuted ? t('trailerUnmute') : t('trailerMute')}
        </button>
      </div>
    </section>
  );
}
