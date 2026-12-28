"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-[900px] px-4 py-16 md:px-6">
      <h1 className="wide text-3xl md:text-5xl">Something went wrong on this page.</h1>
      <p className="mt-3 text-lg text-soft">Your numbers are still saved in this browser. Try again, or reload the page.</p>
      <button type="button" className="btn mt-6" onClick={reset}>Try again</button>
    </main>
  );
}
