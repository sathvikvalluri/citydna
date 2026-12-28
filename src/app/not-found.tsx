import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-[900px] px-4 py-16 md:px-6">
      <h1 className="wide text-3xl md:text-5xl">This page does not exist.</h1>
      <p className="mt-3 text-lg text-soft">The address may be mistyped, or the page may have moved.</p>
      <p className="mt-6"><Link href="/" className="btn inline-flex items-center">Compare offers</Link></p>
    </main>
  );
}
