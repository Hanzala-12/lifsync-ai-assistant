export default function LoadingSpinner({ label = "Loading..." }) {
  return (
    <div className="flex min-h-[30vh] flex-col items-center justify-center gap-3">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-[var(--color-accent)] border-t-transparent" />
      <p className="text-sm muted">{label}</p>
    </div>
  );
}
