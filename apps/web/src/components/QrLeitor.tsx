import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

/**
 * Lê QR pela câmera traseira do celular.
 *
 * Observações de campo:
 *  - câmera no navegador só funciona em HTTPS (ou localhost);
 *  - etiqueta rasgada, suja ou sob pouca luz acontece: por isso existe a
 *    digitação manual. Ela NÃO dispensa a prova de presença — o GPS continua
 *    sendo conferido pela API do mesmo jeito.
 */
export default function QrLeitor({ aoLer, aoFechar, titulo }: {
  aoLer: (codigo: string, manual: boolean) => void;
  aoFechar: () => void;
  titulo: string;
}) {
  const alvoId = useRef(`qr-${Math.random().toString(36).slice(2)}`);
  const leitor = useRef<Html5Qrcode | null>(null);
  const jaLeu = useRef(false);
  const [erroCamera, setErroCamera] = useState('');
  const [manual, setManual] = useState(false);
  const [codigo, setCodigo] = useState('');
  // Referência estável: a função do pai muda a cada render e reiniciaria a câmera sem parar.
  const aoLerRef = useRef(aoLer);
  aoLerRef.current = aoLer;

  useEffect(() => {
    if (manual) return;
    const l = new Html5Qrcode(alvoId.current, { verbose: false });
    leitor.current = l;
    l.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      (texto) => {
        if (jaLeu.current) return; // a câmera dispara várias vezes por segundo
        jaLeu.current = true;
        navigator.vibrate?.(80);
        l.stop().catch(() => undefined).finally(() => aoLerRef.current(texto.trim(), false));
      },
      () => undefined,
    ).catch(() => {
      setErroCamera('Não foi possível abrir a câmera. Verifique a permissão do navegador ou digite o código.');
    });
    return () => {
      if (l.isScanning) l.stop().catch(() => undefined);
    };
  }, [manual]);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-ink-900 text-white" role="dialog" aria-modal="true" aria-label={`Escanear ${titulo}`}>
      <div className="flex items-center justify-between p-4">
        <div>
          <div className="text-xs text-ink-400">Escanear</div>
          <div className="font-extrabold">{titulo}</div>
        </div>
        <button onClick={aoFechar} className="rounded-lg bg-white/10 px-3 py-2 text-sm">Fechar</button>
      </div>

      {!manual ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
          <div id={alvoId.current} className="w-full max-w-sm overflow-hidden rounded-2xl bg-black" />
          {erroCamera
            ? <p className="max-w-sm text-center text-sm text-brand-400">{erroCamera}</p>
            : <p className="text-center text-sm text-ink-300">Aponte para a etiqueta. A leitura é automática.</p>}
          <button onClick={() => setManual(true)} className="text-sm text-ink-300 underline">Etiqueta danificada? Digitar código</button>
        </div>
      ) : (
        <form className="flex flex-1 flex-col justify-center gap-4 p-6" onSubmit={(e) => { e.preventDefault(); if (codigo.trim()) aoLer(codigo.trim().toUpperCase(), true); }}>
          <label className="text-sm text-ink-300" htmlFor="codigo-manual">Código impresso abaixo do QR</label>
          <input id="codigo-manual" autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="RAT-PT-00001"
            className="rounded-xl bg-white px-4 py-3 font-mono text-lg uppercase text-ink-900" autoCapitalize="characters" autoComplete="off" />
          <p className="text-xs text-ink-400">A localização do celular continua sendo conferida. Fora do endereço, o código é recusado.</p>
          <button type="submit" className="btn btn-pri btn-lg">Confirmar código</button>
          <button type="button" onClick={() => setManual(false)} className="text-sm text-ink-300 underline">Voltar para a câmera</button>
        </form>
      )}
    </div>
  );
}
