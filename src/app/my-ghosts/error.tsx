"use client";

export default function MyGhostsError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 lg:py-16">
      <div className="panel p-6 text-center" role="alert">
        <h1 className="font-display text-3xl font-semibold">My Ghosts couldn&apos;t load.</h1>
        <p className="mt-3 text-sm text-muted">Please try loading your collection again.</p>
        <button type="button" onClick={reset} className="btn btn-outline mt-5">Try again</button>
      </div>
    </div>
  );
}
