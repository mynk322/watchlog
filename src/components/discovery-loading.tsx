export function DiscoveryLoading() {
  return <div className="discovery-workspace page-loading" role="status" aria-label="Loading page">
    <span className="sr-only">Getting your next good watch ready…</span>
    <div aria-hidden="true">
      <div className="skeleton loading-eyebrow" />
      <div className="skeleton loading-heading" />
      <div className="skeleton loading-description" />
      <div className="skeleton loading-feature" />
      <div className="movie-grid loading-movies">
        {Array.from({ length: 6 }, (_, index) => <div key={index}>
          <div className="skeleton loading-poster" />
          <div className="skeleton loading-caption" />
        </div>)}
      </div>
    </div>
  </div>;
}
