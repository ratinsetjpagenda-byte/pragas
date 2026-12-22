import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ErroApi } from '../lib/api';
import type { StatusBenu as Status } from '../lib/tipos';
import { hora } from '../lib/formato';
import { useToast } from './ui';

/** Selo da leitura do Benu na agenda (só admin): quando leu, se deu erro, e "ler agora". */
export default function StatusBenu() {
  const qc = useQueryClient();
  const toast = useToast();
  const st = useQuery({
    queryKey: ['benu'],
    queryFn: () => api<Status>('/integracoes/benu'),
    refetchInterval: 60_000,
  });
  const ler = useMutation({
    mutationFn: () => api<Status['resultado']>('/integracoes/benu/sincronizar', { metodo: 'POST' }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['benu'] });
      qc.invalidateQueries({ queryKey: ['os'] });
      if (r?.erro) toast(r.erro, true);
      else toast(`Benu lido: ${r?.criadas ?? 0} novas, ${r?.atualizadas ?? 0} alteradas.`);
    },
    onError: (e) => toast(e instanceof ErroApi ? e.message : 'Não foi possível ler o Benu.', true),
  });

  const s = st.data;
  if (!s) return null;
  if (!s.ligada) {
    return <span className="hidden items-center px-2 text-xs text-ink-400 lg:flex" title={s.motivo ?? ''}>Benu: desligado</span>;
  }
  const erro = s.resultado?.erro;
  const falhas = s.resultado?.falhas.length ?? 0;
  const lendo = ler.isPending || s.lendoAgora;
  const texto = lendo ? 'lendo…' : s.ultimaLeitura ? `lido às ${hora(s.ultimaLeitura)}` : 'ainda não leu';
  const dica = erro
    ? `Última leitura falhou: ${erro}`
    : `${s.osDoBenu} OS do Benu na agenda. Lê sozinho a cada ${s.intervaloMin} min.${falhas ? ` ${falhas} OS não entraram (ver log).` : ''}`;

  return (
    <button onClick={() => ler.mutate()} disabled={lendo} title={dica}
      className={`btn btn-gh btn-sm ${erro ? 'border-red-300 text-red-700' : ''}`}>
      {erro ? '⚠ ' : ''}Benu: {texto} ↻
    </button>
  );
}
