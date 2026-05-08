import { useEffect } from 'react';

export default function App() {
  useEffect(() => {
    // This React app is a wrapper - the main app is in index.html
    // For the build, we use the standalone HTML
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-900 p-8">
      <div className="text-center space-y-4">
        <div className="text-6xl">🤖</div>
        <h1 className="text-2xl font-bold text-white">Multi AI Chat</h1>
        <p className="text-zinc-400">Loading chat interface...</p>
        <p className="text-zinc-600 text-sm">
          If this doesn't redirect, open index.html directly
        </p>
      </div>
    </div>
  );
}
