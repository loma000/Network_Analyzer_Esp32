import { useCallback, useEffect, useRef, useState } from 'react';
import { CHARACTERISTIC_UUID, SERVICE_UUID } from '../ble/constants';
import { parseFrame } from '../ble/parseFrame';
import { createScanAssembler } from '../ble/scanAssembler';
import type { WifiNetwork } from '../ble/types';
import { generateMockScanFrames } from '../mock/mockScan';

export type ConnectionStatus =
  | 'idle' // never connected / user disconnected
  | 'connecting'
  | 'connected'
  | 'disconnected' // link dropped unexpectedly, reconnect possible
  | 'error'
  | 'mock';

export interface WifiScannerState {
  supported: boolean;
  status: ConnectionStatus;
  error: string | null;
  deviceName: string | null;
  networks: WifiNetwork[];
  lastScanAt: Date | null;
  mock: boolean;
  /** True when a previously chosen device can be reconnected without the picker. */
  canReconnect: boolean;
  connect: () => Promise<void>;
  reconnect: () => Promise<void>;
  disconnect: () => void;
  setMock: (on: boolean) => void;
}

const MOCK_INTERVAL_MS = 3000;

const isBluetoothSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator && !!navigator.bluetooth;

/** Always keep the browser's own message: it is the most useful clue when debugging. */
function describeError(e: unknown): string {
  if (e instanceof DOMException) {
    const hint =
      e.name === 'SecurityError'
        ? ' (page must be served over HTTPS or localhost)'
        : e.name === 'NetworkError'
          ? ' (device out of range, busy, or the link dropped)'
          : '';
    return `${e.name}: ${e.message}${hint}`;
  }
  return e instanceof Error ? e.message : String(e);
}

type ConnectStep = 'gatt.connect' | 'getPrimaryService' | 'getCharacteristic' | 'startNotifications';

export function useWifiScanner(): WifiScannerState {
  const supported = isBluetoothSupported();

  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [networks, setNetworks] = useState<WifiNetwork[]>([]);
  const [lastScanAt, setLastScanAt] = useState<Date | null>(null);
  const [mock, setMockState] = useState(false);
  const [hasDevice, setHasDevice] = useState(false);

  const deviceRef = useRef<BluetoothDevice | null>(null);
  const charRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const assemblerRef = useRef(createScanAssembler());
  const userDisconnectRef = useRef(false);

  /** Single entry point for all frames, real or mock. */
  const handleFrameBytes = useCallback((data: DataView | Uint8Array) => {
    const frame = parseFrame(data);
    if (!frame) return; // malformed -> ignore
    const scan = assemblerRef.current.push(frame);
    if (scan) {
      setNetworks(scan);
      setLastScanAt(new Date());
    }
  }, []);

  const onNotify = useCallback(
    (ev: Event) => {
      const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
      if (value) handleFrameBytes(value);
    },
    [handleFrameBytes],
  );

  const onGattDisconnected = useCallback(() => {
    charRef.current?.removeEventListener('characteristicvaluechanged', onNotify);
    charRef.current = null;
    assemblerRef.current.reset();
    if (userDisconnectRef.current) {
      userDisconnectRef.current = false;
      setStatus((s) => (s === 'error' ? s : 'idle')); // keep a failed-connect error visible
    } else {
      setStatus('disconnected');
      setError('Connection to the device was lost.');
    }
  }, [onNotify]);

  const attach = useCallback(
    async (device: BluetoothDevice) => {
      setStatus('connecting');
      setError(null);
      assemblerRef.current.reset();
      let step: ConnectStep = 'gatt.connect';
      let ch: BluetoothRemoteGATTCharacteristic | null = null;
      try {
        const server = await device.gatt!.connect();
        step = 'getPrimaryService';
        const service = await server.getPrimaryService(SERVICE_UUID);
        step = 'getCharacteristic';
        ch = await service.getCharacteristic(CHARACTERISTIC_UUID);
        ch.addEventListener('characteristicvaluechanged', onNotify);
        step = 'startNotifications';
        await ch.startNotifications();
        charRef.current = ch;
        console.info('[BLE] connected and subscribed');
        setStatus('connected');
      } catch (e) {
        console.error(`[BLE] ${step} failed`, e);
        ch?.removeEventListener('characteristicvaluechanged', onNotify);
        // Treat this as a user-initiated disconnect so the error below is not overwritten.
        if (device.gatt?.connected) {
          userDisconnectRef.current = true;
          device.gatt.disconnect();
        }
        setStatus('error');
        setError(`${step} failed: ${describeError(e)}`);
      }
    },
    [onNotify],
  );

  const stopBle = useCallback(() => {
    const dev = deviceRef.current;
    if (dev?.gatt?.connected) {
      userDisconnectRef.current = true;
      dev.gatt.disconnect(); // fires gattserverdisconnected -> onGattDisconnected
    }
  }, []);

  const connect = useCallback(async () => {
    if (!supported) return;
    setMockState(false);
    setError(null);
    try {
      // Must be called directly from a user gesture (click handler).
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [SERVICE_UUID] }],
      });
      if (deviceRef.current && deviceRef.current !== device) {
        deviceRef.current.removeEventListener('gattserverdisconnected', onGattDisconnected);
        stopBle();
      }
      deviceRef.current = device;
      setHasDevice(true);
      setDeviceName(device.name ?? 'Unknown device');
      device.removeEventListener('gattserverdisconnected', onGattDisconnected);
      device.addEventListener('gattserverdisconnected', onGattDisconnected);
      await attach(device);
    } catch (e) {
      // User cancelling the chooser is not really an error.
      if (e instanceof DOMException && e.name === 'NotFoundError') {
        setStatus((s) => (s === 'connecting' ? 'idle' : s));
        return;
      }
      setStatus('error');
      setError(describeError(e));
    }
  }, [supported, attach, onGattDisconnected, stopBle]);

  const reconnect = useCallback(async () => {
    const dev = deviceRef.current;
    if (!dev) return;
    setMockState(false);
    await attach(dev);
  }, [attach]);

  const disconnect = useCallback(() => {
    if (deviceRef.current?.gatt?.connected) stopBle();
    else setStatus('idle');
    setError(null);
  }, [stopBle]);

  const setMock = useCallback(
    (on: boolean) => {
      if (on) stopBle();
      setMockState(on);
      setNetworks([]);
      setLastScanAt(null);
      setError(null);
      assemblerRef.current.reset();
      setStatus(on ? 'mock' : 'idle');
    },
    [stopBle],
  );

  // Mock feed: push encoded frames through the real parser every 3 s.
  useEffect(() => {
    if (!mock) return;
    const tick = () => generateMockScanFrames().forEach(handleFrameBytes);
    tick();
    const id = window.setInterval(tick, MOCK_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [mock, handleFrameBytes]);

  // Clean up on unmount.
  useEffect(
    () => () => {
      const dev = deviceRef.current;
      dev?.removeEventListener('gattserverdisconnected', onGattDisconnected);
      charRef.current?.removeEventListener('characteristicvaluechanged', onNotify);
      if (dev?.gatt?.connected) dev.gatt.disconnect();
    },
    [onGattDisconnected, onNotify],
  );

  return {
    supported,
    status,
    error,
    deviceName,
    networks,
    lastScanAt,
    mock,
    canReconnect: hasDevice && !mock && (status === 'disconnected' || status === 'error' || status === 'idle'),
    connect,
    reconnect,
    disconnect,
    setMock,
  };
}
