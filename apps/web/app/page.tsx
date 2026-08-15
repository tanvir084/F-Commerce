export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-4xl font-bold">F-commerce OS</h1>
      <p className="max-w-md text-center text-gray-600">
        Catalogue, storefront, trust layer and AI assistant for
        Facebook-commerce electronics sellers.
      </p>
      <div className="flex gap-3">
        <a
          href="/login"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Log in
        </a>
        <a
          href="/signup"
          className="rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold hover:bg-gray-100"
        >
          Create your shop
        </a>
      </div>
    </main>
  );
}
