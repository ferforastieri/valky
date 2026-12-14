/**
 * O evento close do <dialog> chega depois de uma troca de detalhe. Quando
 * openDetails reutiliza o mesmo diálogo, o formulário novo já está no DOM e
 * não pode ser limpo pelo close atrasado. Só limpa se ele continuar fechado.
 */
export function shouldClearDetails(dialogOpen: boolean): boolean {
  return !dialogOpen;
}
