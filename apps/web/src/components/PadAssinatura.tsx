import { useEffect, useRef, useState } from 'react';

/**
 * Onde o cliente assina com o dedo, no celular do técnico.
 * Devolve o traço como PNG em data URL — é o que fica registrado na OS.
 *
 * Pointer events cobrem dedo, caneta e mouse com um só caminho; sem
 * `touch-action: none` o navegador rolaria a página em vez de desenhar.
 */
export default function PadAssinatura({ aoMudar }: { aoMudar: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const [temTraco, setTemTraco] = useState(false);

  // O canvas tem duas medidas: a da tela (CSS) e a do bitmap. Sem multiplicar
  // pelo devicePixelRatio, a assinatura sai borrada no celular.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const escala = window.devicePixelRatio || 1;
    c.width = Math.round(c.clientWidth * escala);
    c.height = Math.round(c.clientHeight * escala);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(escala, escala);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0D0D10';
  }, []);

  function ponto(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  const ctx = () => ref.current?.getContext('2d') ?? null;

  function comecar(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = ctx();
    if (!c) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    desenhando.current = true;
    const p = ponto(e);
    c.beginPath();
    c.moveTo(p.x, p.y);
  }
  function mover(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = ctx();
    if (!desenhando.current || !c) return;
    const p = ponto(e);
    c.lineTo(p.x, p.y);
    c.stroke();
    if (!temTraco) setTemTraco(true);
  }
  function terminar() {
    if (!desenhando.current) return;
    desenhando.current = false;
    // Fundo transparente vira preto em alguns visualizadores de PDF; o PNG
    // sai como está e o fundo branco é aplicado ao exibir.
    aoMudar(ref.current?.toDataURL('image/png') ?? null);
  }
  function limpar() {
    const c = ref.current;
    const x = ctx();
    if (!c || !x) return;
    x.clearRect(0, 0, c.width, c.height);
    setTemTraco(false);
    aoMudar(null);
  }

  return (
    <div>
      <canvas
        ref={ref}
        onPointerDown={comecar}
        onPointerMove={mover}
        onPointerUp={terminar}
        onPointerCancel={terminar}
        className="h-40 w-full touch-none rounded-xl border-[1.5px] border-dashed border-ink-300 bg-white"
      />
      <div className="mt-1 flex items-center justify-between text-[11px] text-ink-400">
        <span>{temTraco ? 'Assinatura capturada.' : 'Peça ao cliente para assinar com o dedo.'}</span>
        <button type="button" onClick={limpar} className="font-bold text-ink-900 underline">Limpar</button>
      </div>
    </div>
  );
}
