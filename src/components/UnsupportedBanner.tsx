export function UnsupportedBanner() {
  return (
    <div className="banner" role="alert">
      <strong>Web Bluetooth is not available in this browser.</strong>
      <p>
        It is supported in <b>Chrome</b> and <b>Edge</b> on desktop (Windows, macOS, Linux, ChromeOS) and on{' '}
        <b>Android</b>. The page must be served over HTTPS (or from <code>localhost</code>).
      </p>
      <p>
        <b>iPhone / iPad:</b> Safari does not support Web Bluetooth — use the{' '}
        <a href="https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055" target="_blank" rel="noreferrer">
          Bluefy
        </a>{' '}
        browser instead. Firefox is not supported.
      </p>
      <p>You can still try the UI with the “Mock data” toggle.</p>
    </div>
  );
}
