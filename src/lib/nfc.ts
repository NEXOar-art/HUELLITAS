interface NdefRecordInit {
  recordType: string;
  data?: string | BufferSource;
}

interface NdefMessageEvent extends Event {
  message: {
    records: Array<{
      recordType: string;
      data?: DataView;
      decoding?: string;
    }>;
  };
}

interface NdefReaderInstance {
  write: (message: { records: NdefRecordInit[] }) => Promise<void>;
  scan: (options?: { signal?: AbortSignal }) => Promise<void>;
  onreading: ((event: NdefMessageEvent) => void) | null;
  onreadingerror: (() => void) | null;
}

declare global {
  interface Window {
    NDEFReader?: new () => NdefReaderInstance;
  }
}

export function isWebNfcSupported(): boolean {
  return typeof window !== 'undefined' && 'NDEFReader' in window;
}

export async function writeUrlToNfcTag(url: string): Promise<{ ok: boolean; message: string }> {
  if (!isWebNfcSupported() || !window.NDEFReader) {
    return {
      ok: false,
      message:
        'Tu navegador no admite escritura NFC directa. Usá Chrome en Android o grabá el enlace con la app NFC Tools.',
    };
  }

  try {
    const ndef = new window.NDEFReader();
    await ndef.write({
      records: [{ recordType: 'url', data: url }],
    });
    return {
      ok: true,
      message: 'Etiqueta NFC grabada correctamente con la ficha de HUELLITAS.',
    };
  } catch (err) {
    const errorName = err instanceof Error ? err.name : '';
    if (errorName === 'NotAllowedError') {
      return {
        ok: false,
        message: 'Permiso NFC denegado. Habilitá NFC en tu dispositivo e intentá nuevamente.',
      };
    }
    if (errorName === 'AbortError') {
      return {
        ok: false,
        message: 'Grabación NFC cancelada antes de completarse.',
      };
    }
    return {
      ok: false,
      message:
        'No se pudo grabar la etiqueta. Verificá que sea compatible (NTAG213/215/216) y acercala bien al teléfono.',
    };
  }
}

export function startNfcScan(
  onUrlDetected: (url: string) => void,
  onError: (msg: string) => void
): AbortController | null {
  if (!isWebNfcSupported() || !window.NDEFReader) {
    onError(
      'Este navegador no tiene lectura NFC directa. Podés acercar el celular fuera del navegador o ingresar el código del collar.'
    );
    return null;
  }

  const controller = new AbortController();
  const ndef = new window.NDEFReader();

  ndef
    .scan({ signal: controller.signal })
    .then(() => {
      ndef.onreading = (event) => {
        const decoder = new TextDecoder();
        for (const record of event.message.records) {
          if (record.recordType === 'url' && record.data) {
            onUrlDetected(decoder.decode(record.data));
            return;
          }
          if (record.recordType === 'text' && record.data) {
            onUrlDetected(decoder.decode(record.data));
            return;
          }
        }
        onError('Se detectó una etiqueta NFC, pero no contiene un enlace de HUELLITAS.');
      };
      ndef.onreadingerror = () => {
        onError('No se pudo leer la etiqueta. Mantené el collar quieto cerca del teléfono.');
      };
    })
    .catch(() => {
      onError('No se pudo activar el lector NFC. Verificá que NFC esté encendido y otorgá permiso.');
    });

  return controller;
}
