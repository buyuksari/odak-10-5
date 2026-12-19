import { useState } from 'react';
import { appNow } from '../services/clock.js';
import { store } from '../services/store.js';
import { ErrorBanner } from './ErrorBanner.jsx';

/**
 * run(aksiyon, payload, başarıMesajı, idempotencyKey?) -> yanıt.
 * notice: son işlemin sonucu (modal içinde veya sayfada gösterilir).
 */
export function useAction(role) {
  const [result, setResult] = useState(null);
  const run = (action, payload, message, idempotencyKey) => {
    const response = action({ store, role, idempotencyKey, now: appNow }, payload);
    setResult(response.ok ? { ok: true, message } : { ok: false, message: response.error.message });
    return response;
  };
  const clear = () => setResult(null);
  const notice = result && (result.ok
    ? <p className="ok-note is-success" role="status">{result.message}</p>
    : <ErrorBanner message={result.message} />);
  return { run, notice, clear };
}
