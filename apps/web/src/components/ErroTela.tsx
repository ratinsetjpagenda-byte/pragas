import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Se uma tela quebrar ao renderizar, o React desmonta o app inteiro e o usuário
 * vê uma página em branco — sem saber se o que fez foi salvo. Esta barreira mostra
 * uma mensagem e um caminho de volta. (O técnico em campo não pode ficar sem resposta.)
 */
export default class ErroTela extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('Erro de tela:', erro, info.componentStack);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="grid min-h-full place-items-center bg-ink-50 p-6">
        <div className="card max-w-sm p-6 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-brand-500 text-xl font-extrabold text-ink-900">!</div>
          <h1 className="text-lg font-extrabold text-ink-900">Esta tela encontrou um problema</h1>
          <p className="mt-2 text-sm text-ink-500">
            O que você já salvou continua salvo no servidor. Recarregue para continuar de onde parou.
          </p>
          <button onClick={() => window.location.reload()} className="btn btn-pri btn-md mt-5 w-full">Recarregar</button>
          <button onClick={() => { window.location.href = '/'; }} className="btn btn-gh btn-md mt-2 w-full">Ir para o início</button>
        </div>
      </div>
    );
  }
}
