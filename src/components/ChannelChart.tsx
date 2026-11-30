import { useEffect, useId, useRef, useState } from 'react';
import type { WifiNetwork } from '../ble/types';
import { useAnimatedNetworks } from '../hooks/useAnimatedNetworks';
import { bssidColor } from '../utils/color';
import { channelToMHz } from '../utils/frequency';

const X_MIN = 0;
const X_MAX = 15;
const Y_MIN = -100;
const Y_MAX = -20;
const CHANNELS = Array.from({ length: 14 }, (_, i) => i + 1);
const Y_TICKS = Array.from({ length: 9 }, (_, i) => Y_MIN + i * 10);
const HALF_WIDTH = 2; // ±2 channels = 20 MHz

const M = { top: 24, right: 16, bottom: 64, left: 60 };
/** Non-overlapping 2.4 GHz channels: always labelled with MHz, even on narrow screens. */
const KEY_CHANNELS = new Set([1, 6, 11, 14]);

interface Props {
  networks: WifiNetwork[];
  highlight?: string | null;
  onHover?: (bssid: string | null) => void;
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function ChannelChart({ networks, highlight, onHover }: Props) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const height = Math.round(Math.min(480, Math.max(300, width * 0.5)));
  const clipId = useId();
  const animated = useAnimatedNetworks(networks);

  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const sx = (ch: number) => M.left + ((ch - X_MIN) / (X_MAX - X_MIN)) * plotW;
  const sy = (dbm: number) => M.top + ((Y_MAX - dbm) / (Y_MAX - Y_MIN)) * plotH;

  /**
   * y = rssi - (rssi + 100) * (dx/2)^2 is exactly a quadratic Bézier from
   * (c-2, -100) to (c+2, -100) with control point (c, 2*rssi + 100).
   */
  const curvePath = (channel: number, rssi: number) => {
    const x0 = sx(channel - HALF_WIDTH);
    const x1 = sx(channel + HALF_WIDTH);
    const cx = sx(channel);
    return `M${x0},${sy(Y_MIN)} Q${cx},${sy(2 * rssi + 100)} ${x1},${sy(Y_MIN)}`;
  };

  const compact = width < 520;
  const showAllMHz = plotW / (X_MAX - X_MIN) >= 34; // room for "2412" under every channel

  return (
    <div ref={wrapRef} className="chart-wrap">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Wi-Fi channel graph: signal strength per channel"
        className="chart"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={M.left} y={M.top - 20} width={plotW} height={plotH + 20} />
          </clipPath>
        </defs>

        {/* Grid */}
        <g className="grid">
          {Y_TICKS.map((v) => (
            <line key={v} x1={M.left} x2={M.left + plotW} y1={sy(v)} y2={sy(v)} strokeDasharray="4 4" />
          ))}
          {CHANNELS.map((c) => (
            <line key={c} className="grid-v" x1={sx(c)} x2={sx(c)} y1={M.top} y2={M.top + plotH} />
          ))}
        </g>

        {/* Axes */}
        <g className="axis">
          <line x1={M.left} x2={M.left + plotW} y1={M.top + plotH} y2={M.top + plotH} />
          <line x1={M.left} x2={M.left} y1={M.top} y2={M.top + plotH} />
          {CHANNELS.map((c) => (
            <text key={c} x={sx(c)} y={M.top + plotH + 18} textAnchor="middle">
              {c}
            </text>
          ))}
          {CHANNELS.filter((c) => showAllMHz || KEY_CHANNELS.has(c)).map((c) => (
            <text key={`f${c}`} className="mhz" x={sx(c)} y={M.top + plotH + 33} textAnchor="middle">
              {channelToMHz(c)}
            </text>
          ))}
          {Y_TICKS.map((v) => (
            <text key={v} x={M.left - 8} y={sy(v)} textAnchor="end" dominantBaseline="middle">
              {v}
            </text>
          ))}
          <text className="axis-label" x={M.left + plotW / 2} y={height - 8} textAnchor="middle">
            Wi-Fi Channels (MHz)
          </text>
          <text
            className="axis-label"
            transform={`translate(16 ${M.top + plotH / 2}) rotate(-90)`}
            textAnchor="middle"
          >
            Signal Strength [dBm]
          </text>
        </g>

        {/* Networks */}
        <g clipPath={`url(#${clipId})`}>
          {animated.map(({ network: n, rssi, opacity }) => {
            const dim = highlight && highlight !== n.bssid;
            const isHi = highlight === n.bssid;
            return (
              <g
                key={n.bssid}
                className="net"
                style={{ opacity: opacity * (dim ? 0.25 : 1) }}
                onMouseEnter={() => onHover?.(n.bssid)}
                onMouseLeave={() => onHover?.(null)}
              >
                <path
                  d={curvePath(n.channel, rssi)}
                  fill={bssidColor(n.bssid, isHi ? 0.3 : 0.14)}
                  stroke={bssidColor(n.bssid)}
                  strokeWidth={isHi ? 3 : 2}
                />
                <text
                  className={`ssid-label${n.ssid ? '' : ' hidden-ssid'}`}
                  x={sx(n.channel)}
                  y={sy(rssi) - 6}
                  textAnchor="middle"
                  fill={bssidColor(n.bssid)}
                  fontSize={compact ? 10 : 12}
                >
                  {n.ssid || '(hidden)'}
                </text>
              </g>
            );
          })}
        </g>

        {networks.length === 0 && animated.length === 0 && (
          <text className="empty" x={M.left + plotW / 2} y={M.top + plotH / 2} textAnchor="middle">
            Waiting for scan data…
          </text>
        )}
      </svg>
    </div>
  );
}
