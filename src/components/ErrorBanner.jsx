import { Component } from 'react';
import { TriangleAlert } from 'lucide-react';

export function ErrorBanner({ title = 'İşlem tamamlanamadı', message, onRetry }) {
  return (
    <div className="ok-error" role="alert">
      <TriangleAlert size={20} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        {message && <p>{message}</p>}
      </div>
      {onRetry && <button type="button" className="ok-btn" onClick={onRetry}>Yeniden dene</button>}
    </div>
  );
}

export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <ErrorBanner title="Ekran yüklenemedi" message={error.message} onRetry={() => this.setState({ error: null })} />;
  }
}
