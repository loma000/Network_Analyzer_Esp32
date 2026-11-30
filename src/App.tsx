import { useState } from 'react';
import { ChannelChart } from './components/ChannelChart';
import { NetworkTable } from './components/NetworkTable';
import { StatusBar } from './components/StatusBar';
import { UnsupportedBanner } from './components/UnsupportedBanner';
import { useWifiScanner } from './hooks/useWifiScanner';

export default function App() {
  const scanner = useWifiScanner();
  const [hover, setHover] = useState<string | null>(null);

  return (
    <div className="app">
      <StatusBar scanner={scanner} />
      {!scanner.supported && <UnsupportedBanner />}
      <main>
        <section className="card">
          <ChannelChart networks={scanner.networks} highlight={hover} onHover={setHover} />
        </section>
        <section className="card">
          <NetworkTable networks={scanner.networks} highlight={hover} onHover={setHover} />
        </section>
      </main>
    </div>
  );
}
