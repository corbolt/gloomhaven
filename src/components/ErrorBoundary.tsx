import { Component, type ReactNode } from 'react';
import { exportJson, resetAll } from '../lib/store';

/** Fängt Renderfehler ab, damit die App nicht dauerhaft weiß bleibt. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  private download = () => {
    const url = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `gloomhaven-notfall-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  private reset = () => {
    if (!confirm('Wirklich alle Daten löschen? Exportiere vorher eine Sicherung.')) return;
    resetAll();
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app">
        <div className="card col" style={{ marginTop: '2rem' }}>
          <h2>Etwas ist schiefgelaufen</h2>
          <p className="muted small">Die gespeicherten Daten konnten nicht angezeigt werden: {this.state.error.message}</p>
          <div className="row">
            <button className="btn btn-primary" onClick={this.download}>Daten exportieren</button>
            <button className="btn" onClick={() => this.setState({ error: null })}>Erneut versuchen</button>
            <button className="btn btn-danger" onClick={this.reset}>Alle Daten löschen</button>
          </div>
        </div>
      </div>
    );
  }
}
