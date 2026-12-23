import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

/** A display error stays on its screen: the menu and the other pages keep working. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Screen error:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid min-h-[60dvh] place-items-center px-4" role="alert">
        <div className="ui-card max-w-sm p-6 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-lg bg-amber-50 text-amber-700"><AlertTriangle className="h-5 w-5" aria-hidden="true" /></span>
          <h1 className="mt-3 text-base font-semibold text-slate-900">Cet écran n'a pas pu s'afficher</h1>
          <p className="mt-1 text-sm text-slate-600">Ce que le serveur a confirmé est bien enregistré. Rechargez la page pour continuer.</p>
          <button type="button" className="ui-btn ui-btn-primary mt-4" onClick={() => window.location.reload()}><RefreshCw /> Recharger la page</button>
        </div>
      </div>
    );
  }
}
