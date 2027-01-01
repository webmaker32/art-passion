export default function CraftIdeaLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading idea"
      className="skeleton-shimmer mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12"
      role="status"
    >
      <div className="mx-auto max-w-3xl">
        <div className="bg-muted h-5 w-64 max-w-full rounded" />
        <div className="bg-muted mt-5 h-10 w-3/4 rounded-lg" />
        <div className="bg-muted mt-4 h-16 rounded" />
        <div className="bg-muted mt-6 aspect-[4/3] rounded-2xl sm:aspect-[16/9]" />
        <div className="bg-muted mt-10 h-48 rounded" />
      </div>
    </div>
  );
}
