// Avaliações da seção "O que dizem sobre a ..." (site do cliente, /).
// Fonte única: o render (js/avaliacoesUI.js) só lê este objeto.
//
// Para a versão real:
//  1. Troque `lista` pelas avaliações reais do Google da casa (mesmo formato).
//  2. Atualize `resumo.nota` e `resumo.total` e mude `resumo.ehExemplo` para false
//     (a faixa "Avaliações de exemplo" some sozinha).
//  3. Preencha `urlAvaliar` com o link de avaliação do Google da barbearia.
//
// Formato de cada avaliação: { nome, data: 'AAAA-MM-DD', nota: 1 a 5, texto, fotoUrl (opcional) }.
// Sem fotoUrl, o avatar mostra a inicial do nome sobre uma cor sólida.
//
// Demo: nomes 100% fictícios, textos de exemplo.

export const AVALIACOES = {
  resumo: { nota: 5, total: 187, ehExemplo: true },
  // Vazio na demo: o botão "Avalie a gente no Google" só mostra um aviso.
  urlAvaliar: '',
  lista: [
    { nome: 'Thiago Moura', data: '2026-12-12', nota: 5, texto: 'O corte ficou perfeito, do jeito que eu pedi. Marquei pelo site em dois minutos e fui atendido no horário.' },
    { nome: 'Leandro Paixão', data: '2026-12-09', nota: 5, texto: 'Atendimento tranquilo, sem pressa. O Rafa explica o que vai fazer antes de começar. Já virei cliente.' },
    { nome: 'Bruno Tavares', data: '2026-12-06', nota: 5, texto: 'Ambiente limpo, música boa e café na hora. Corte e barba saíram impecáveis.' },
    { nome: 'Diego Almeida', data: '2026-12-02', nota: 5, texto: 'Levei meu filho pela primeira vez e ele saiu feliz da vida. Paciência nota 10 com criança.' },
    { nome: 'Felipe Rangel', data: '2026-11-27', nota: 5, texto: 'Pontual demais. Cheguei, sentei e em meia hora tava pronto. Barba bem alinhada.' },
    { nome: 'Matheus Lins', data: '2026-11-21', nota: 5, texto: 'Melhor corte que fiz no bairro. Acertou o acabamento e o risco de primeira.' },
    { nome: 'Caio Barreto', data: '2026-11-15', nota: 5, texto: 'Gostei que dá pra remarcar pelo celular. Atendimento educado e o corte durou bem.' },
    { nome: 'Vinícius Prado', data: '2026-11-08', nota: 5, texto: 'Espaço confortável e organizado. O acabamento na navalha ficou muito bom.' },
    { nome: 'Gustavo Henrique', data: '2026-10-30', nota: 5, texto: 'Faço o corte a cada 15 dias e sempre sai igual. Confiança total no trabalho.' },
    { nome: 'Rodrigo Siqueira', data: '2026-10-24', nota: 5, texto: 'Atendimento de primeira, conversa boa e preço justo. Recomendo pra todo mundo.' },
  ],
};
