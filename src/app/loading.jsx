export default function HomeLoading() {
  return (
    <div className="stack-lg" aria-busy="true" aria-label="Loading catalog">
      <div className="skeleton-box" style={{ height: '18rem', borderRadius: 'var(--radius-xl)' }} />
      <div className="surface-card stack-md">
        <div className="skeleton-box skeleton-line" style={{ width: '40%', height: '1.5rem' }} />
        <div className="skeleton-box skeleton-line" style={{ height: '2.5rem' }} />
      </div>
      <div className="anime-grid">
        {Array.from({ length: 12 }).map((_, idx) => (
          <div key={idx} className="skeleton-card">
            <div className="skeleton-box skeleton-poster" />
            <div className="skeleton-box skeleton-line" />
            <div className="skeleton-box skeleton-line-short" />
          </div>
        ))}
      </div>
    </div>
  );
}
