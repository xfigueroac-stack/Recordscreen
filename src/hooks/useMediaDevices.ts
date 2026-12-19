import { useCallback, useEffect, useState } from 'react';
import type { DeviceOption } from '../types/studio';

export function useMediaDevices() {
  const [cameras, setCameras] = useState<DeviceOption[]>([]);
  const [microphones, setMicrophones] = useState<DeviceOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setError('Tu navegador no permite listar dispositivos multimedia.');
      return;
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Cámara ${idx + 1}`,
          kind: d.kind,
        }));

      const audioInputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Micrófono ${idx + 1}`,
          kind: d.kind,
        }));

      setCameras(videoInputs);
      setMicrophones(audioInputs);
      setError(null);
    } catch {
      setError('No se pudieron leer los dispositivos de audio y video.');
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const handleChange = () => {
      void refreshDevices();
    };
    md.addEventListener('devicechange', handleChange);
    return () => {
      md.removeEventListener('devicechange', handleChange);
    };
  }, [refreshDevices]);

  return {
    cameras,
    microphones,
    deviceError: error,
    refreshDevices,
  };
}
