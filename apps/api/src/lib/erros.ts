/**
 * Erros de domínio. O handler global traduz cada um para HTTP.
 * A mensagem é escrita para o usuário final — ela aparece na tela.
 */
export class ErroApp extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    message: string,
    readonly detalhes?: unknown,
  ) {
    super(message);
    this.name = 'ErroApp';
  }
}

export const ErroValidacao = (msg: string, detalhes?: unknown) =>
  new ErroApp(422, 'VALIDACAO', msg, detalhes);

export const ErroNaoEncontrado = (o = 'Registro') =>
  new ErroApp(404, 'NAO_ENCONTRADO', `${o} não encontrado.`);

export const ErroNaoAutenticado = (msg = 'Faça login para continuar.') =>
  new ErroApp(401, 'NAO_AUTENTICADO', msg);

export const ErroSemPermissao = (msg = 'Seu perfil não tem acesso a esta ação.') =>
  new ErroApp(403, 'SEM_PERMISSAO', msg);

export const ErroConflito = (msg: string) => new ErroApp(409, 'CONFLITO', msg);

/** Regra de negócio violada — ex.: fechar OS sem ler todos os QR. */
export const ErroRegra = (msg: string, detalhes?: unknown) =>
  new ErroApp(409, 'REGRA_NEGOCIO', msg, detalhes);
