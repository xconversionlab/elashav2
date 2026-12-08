import { Component, type ReactNode } from 'react';

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-dark p-6 text-center text-bone">
      <h1 className="font-display text-4xl">Something went wrong</h1>
      <p>Your account and saved bag are not deleted. Reload to try again.</p>
      <button className="border border-crimson px-6 py-3" onClick={() => window.location.reload()}>Reload ELASHA</button>
      <a href="/" className="underline">Return home</a>
    </main>;
  }
}
