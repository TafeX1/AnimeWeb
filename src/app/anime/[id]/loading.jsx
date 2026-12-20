export default function AnimeDetailsLoading() {
  return (
    <div className="stack-lg" aria-busy="true" aria-label="Loading anime details">
      <div className="skeleton-box" style={{ width: '8rem', height: '2rem' }} />
      <div
        className="skeleton-box"
        style={{ height: 'clamp(220px, 32dvh, 320px)', borderRadius: 'var(--radius-xl)' }}
      />
      <div className="surface-card details-header-grid">
        <div className="skeleton-box skeleton-poster" />
        <div className="stack-md">
          <div className="skeleton-box skeleton-line" style={{ width: '65%', height: '1.75rem' }} />
          <div className="skeleton-box skeleton-line-short" />
          <div className="skeleton-box skeleton-line" style={{ height: '5rem' }} />
        </div>
      </div>
      <div className="details-columns">
        <div className="skeleton-box" style={{ height: '18rem' }} />
        <div className="skeleton-box" style={{ height: '18rem' }} />
      </div>
    </div>
  );
}
