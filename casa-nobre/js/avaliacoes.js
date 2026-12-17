// Avaliações da seção "O que dizem sobre a ..." (site do cliente).
// Fonte única: o render (js/avaliacoesUI.js) só lê este objeto.
// Versão real: troque `lista` pelas avaliações reais do Google, atualize `resumo` e mude
// `ehExemplo` para false (a etiqueta "Avaliações de exemplo" some). O link de avaliação
// fica em js/casa.config.js (linkAvaliacao).
// Demo: nomes 100% fictícios e textos de exemplo.

import { CASA } from './casa.config.js';

export const AVALIACOES = {
  resumo: { nota: 4.9, total: 312, ehExemplo: true },
  urlAvaliar: CASA.linkAvaliacao,
  lista: [
    { nome: 'Caíque Dornelles', data: '2026-12-13', nota: 5, texto: 'Marquei com o Thiago pelo site e escolhi o horário na hora. Degradê no capricho e fui atendido pontualmente.' },
    { nome: 'Jefferson Amaral', data: '2026-12-10', nota: 5, texto: 'O Seu Valdir é outro nível na navalha. Toalha quente, barba desenhada e uma conversa boa.' },
    { nome: 'Rodrigo Bezerra', data: '2026-12-07', nota: 5, texto: 'Primeira barbearia que entende cabelo crespo de verdade. O Léo sabe o que faz.' },
    { nome: 'Henrique Albano', data: '2026-12-03', nota: 5, texto: 'Ambiente bonito, limpo, ar no talo. Fiz corte e sobrancelha com o Davi, saí novo.' },
    { nome: 'Matias Quaresma', data: '2026-11-28', nota: 5, texto: 'Gostei de poder escolher o barbeiro ou deixar sem preferência. Cheguei e já sentei.' },
    { nome: 'Leonel Furtado', data: '2026-11-22', nota: 4, texto: 'Corte muito bom. Num sábado à tarde demorou uns minutos a mais, mas avisaram pelo WhatsApp.' },
    { nome: 'Davison Prestes', data: '2026-11-16', nota: 5, texto: 'Levo meu filho e meu pai, cada um com o seu barbeiro. Todo mundo sai satisfeito.' },
    { nome: 'Úrsulo Teles', data: '2026-11-09', nota: 5, texto: 'Barba alinhada e corte social como eu pedi. Equipe educada do começo ao fim.' },
    { nome: 'Patrick Saldanha', data: '2026-11-02', nota: 5, texto: 'Fácil de estacionar e o agendamento pelo celular funciona bem. Virei cliente fixo.' },
  ],
};
