import type { WifiScannerState } from '../hooks/useWifiScanner';

const STATUS_TEXT: Record<WifiScannerState['status'], string> = {
  idle: 'Not connected',
  connecting: 'Connecting…',
  connected: 'Connected',
  disconnected: 'Disconnected',
  error: 'Error',
  mock: 'Mock data',
};

export function StatusBar({ scanner }: { scanner: WifiScannerState }) {
  const { status, deviceName, lastScanAt, networks, error, supported, mock, canReconnect } = scanner;
  const busy = status === 'connecting';

  return (
    <header className="status-bar">
      <div className="title">
        <h1>Wi-Fi Analyzer</h1>
        <span className="subtitle">ESP32 over Web Bluetooth</span>
      </div>

      <div className="status-info">
        <span className={`pill pill-${status}`}>
          <span className="dot" />
          {STATUS_TEXT[status]}
          {status === 'connected' && deviceName ? ` · ${deviceName}` : ''}
        </span>
        <span className="meta">
          Last scan: <strong>{lastScanAt ? lastScanAt.toLocaleTimeString() : '—'}</strong>
          {' · '}
          {networks.length} network{networks.length === 1 ? '' : 's'}
        </span>
        {error && <span className="error-text">{error}</span>}
      </div>

      <div className="controls">
        {status === 'connected' ? (
          <button onClick={scanner.disconnect}>Disconnect</button>
        ) : (
          <>
            {canReconnect && (
              <button onClick={scanner.reconnect} disabled={busy}>
                Reconnect
              </button>
            )}
            <button className="primary" onClick={scanner.connect} disabled={!supported || busy}>
              {busy ? 'Connecting…' : 'Connect'}
            </button>
          </>
        )}
        <label className="toggle">
          <input type="checkbox" checked={mock} onChange={(e) => scanner.setMock(e.target.checked)} />
          <span className="track" />
          Mock data
        </label>
      </div>
    </header>
  );
}
