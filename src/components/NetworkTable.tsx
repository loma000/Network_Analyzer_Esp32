import { AUTH_OPEN, authLabel, type WifiNetwork } from '../ble/types';
import { bssidColor } from '../utils/color';

interface Props {
  networks: WifiNetwork[];
  highlight?: string | null;
  onHover?: (bssid: string | null) => void;
}

export function NetworkTable({ networks, highlight, onHover }: Props) {
  return (
    <div className="table-wrap">
      <table className="net-table">
        <thead>
          <tr>
            <th>SSID</th>
            <th>BSSID</th>
            <th className="num">RSSI</th>
            <th className="num">Ch</th>
            <th>Security</th>
          </tr>
        </thead>
        <tbody>
          {networks.length === 0 ? (
            <tr>
              <td colSpan={5} className="empty-row">
                No networks yet.
              </td>
            </tr>
          ) : (
            networks.map((n) => {
              const open = n.auth === AUTH_OPEN;
              return (
                <tr
                  key={n.bssid}
                  className={`${open ? 'open' : ''}${highlight === n.bssid ? ' hi' : ''}`}
                  onMouseEnter={() => onHover?.(n.bssid)}
                  onMouseLeave={() => onHover?.(null)}
                >
                  <td>
                    <span className="swatch" style={{ background: bssidColor(n.bssid) }} />
                    {n.ssid ? n.ssid : <em className="muted">(hidden)</em>}
                  </td>
                  <td className="mono">{n.bssid}</td>
                  <td className="num">{n.rssi} dBm</td>
                  <td className="num">{n.channel}</td>
                  <td>
                    {open ? <span className="badge-open">OPEN</span> : authLabel(n.auth)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
