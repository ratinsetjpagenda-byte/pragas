import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { CaixaErro, Modal, useToast } from './ui';

/** Troca de senha. A API encerra todas as sessões depois: o usuário entra de novo. */
export default function TrocarSenha({ aoFechar }: { aoFechar: () => void }) {
  const { sair } = useAuth();
  const navegar = useNavigate();
  const toast = useToast();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repetir, setRepetir] = useState('');

  const forte = nova.length >= 10 && /[a-zA-Z]/.test(nova) && /\d/.test(nova);
  const confere = nova === repetir;

  const trocar = useMutation({
    mutationFn: () => api('/auth/trocar-senha', { metodo: 'POST', corpo: { senhaAtual: atual, novaSenha: nova } }),
    onSuccess: async () => {
      toast('Senha alterada. Entre com a nova senha.');
      await sair();
      navegar('/entrar');
    },
  });

  return (
    <Modal aberto aoFechar={aoFechar} grupo="Minha conta" titulo="Trocar senha" largura="max-w-md"
      rodape={<button disabled={!atual || !forte || !confere || trocar.isPending} onClick={() => trocar.mutate()} className="btn btn-pri btn-lg w-full">
        {trocar.isPending ? 'Salvando…' : 'Trocar senha'}
      </button>}>
      <div className="space-y-4">
        <div><label className="lbl" htmlFor="s-atual">Senha atual</label>
          <input id="s-atual" type="password" autoComplete="current-password" className="fld" value={atual} onChange={(e) => setAtual(e.target.value)} /></div>
        <div><label className="lbl" htmlFor="s-nova">Nova senha</label>
          <input id="s-nova" type="password" autoComplete="new-password" className="fld" value={nova} onChange={(e) => setNova(e.target.value)} />
          <p className={`mt-1 text-xs ${nova && !forte ? 'text-brand-700' : 'text-ink-400'}`}>Mínimo 10 caracteres, com letras e números.</p></div>
        <div><label className="lbl" htmlFor="s-rep">Repita a nova senha</label>
          <input id="s-rep" type="password" autoComplete="new-password" className="fld" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
          {repetir && !confere && <p className="mt-1 text-xs text-brand-700">As senhas não conferem.</p>}</div>
        <p className="text-xs text-ink-400">Por segurança, todas as suas sessões abertas serão encerradas.</p>
        {trocar.error && <CaixaErro erro={trocar.error} />}
      </div>
    </Modal>
  );
}
