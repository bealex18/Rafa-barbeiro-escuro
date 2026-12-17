// =====================================================================
// CONFIGURAÇÃO DA CASA (arquivo único de identidade)
// Tudo que muda de uma barbearia para outra fica aqui: nome, logo, cor de marca,
// endereço, horários, WhatsApp, link de avaliação, equipe e serviços.
// Nenhum nome da casa está escrito direto no HTML: as páginas leem daqui.
// Este arquivo roda no navegador e no Node (testes): sem DOM, sem storage.
// =====================================================================

export const CASA = Object.freeze({
  // ---------- Identidade ----------
  nome: 'Casa Nobre Barbearia',
  nomeCurto: 'Casa Nobre',
  bairro: 'Barra da Tijuca',
  cidade: 'Rio de Janeiro',

  // Logo: com `arquivo` vazio, o site desenha o monograma provisório (iniciais num círculo escuro).
  // Para usar a logo real, ponha o arquivo em assets/img/ e preencha `arquivo` (ex.: 'assets/img/logo.png').
  logo: {
    arquivo: '',
    monograma: 'CN',
    alt: 'Logo da Casa Nobre Barbearia',
  },

  // Cor de marca (botões principais). Texto escuro em cima (contraste 11:1).
  // NÃO use amarelo: #FFD400 é a cor fixa de "novo pelo site" no painel.
  corMarca: '#D8CBB4',
  corMarcaTexto: '#111111',

  // Endereço FICTÍCIO (demo). lat/lng aproximados da Barra da Tijuca, usados no mapa e nos botões de rota.
  endereco: 'Av. das Américas, 0000 · Barra da Tijuca, Rio de Janeiro',
  enderecoNota: 'Endereço fictício',
  lat: -23.0003,
  lng: -43.3653,

  // WhatsApp da casa. Vazio na demo: os botões abrem o WhatsApp sem destinatário.
  // Na versão real: só dígitos com DDI, ex.: '5521999999999'.
  whatsapp: '',
  whatsappExibicao: '(21) 90000-0000',

  // Link de avaliação do Google. Vazio na demo: o botão "Avalie a gente no Google" só mostra um aviso.
  linkAvaliacao: '',

  // Contato comercial da GBA Systems (B2B). Vazio = botão oculto.
  whatsappComercial: '',

  // ---------- Funcionamento ----------
  // 0 = domingo ... 6 = sábado. Segunda a sábado, 9h às 21h. Sem pausa fixa de almoço:
  // cada barbeiro pode ter pausa própria (equipe[].pausas).
  horario: {
    diasAbertos: [1, 2, 3, 4, 5, 6],
    abre: '09:00',
    fecha: '21:00',
    texto: 'Segunda a sábado, 9h às 21h',
    textoFechado: 'Domingo fechado',
  },
  intervaloGradeMin: 30, // horários oferecidos de 30 em 30 minutos
  janelaDias: 30, // o cliente marca de hoje até 29 dias à frente
  maxServicosPorPedido: 3,
  observacoesMax: 300,
  diasParaSumido: 30, // mais que isso sem voltar = cliente sumido
  fuso: 'America/Sao_Paulo',
  offsetIso: '-03:00', // fuso fixo de Brasília (sem horário de verão desde 2019)

  // ---------- Equipe (fotos ilustrativas) ----------
  // id: string estável (UUID). foto: 4:5 (720x900). avatar: quadrado 160px.
  // pausas: intervalos sem atendimento, próprios de cada barbeiro (opcional).
  equipe: [
    {
      id: '6f1c2a4e-1b7d-4c55-9a10-0a1b2c3d4e01',
      nome: 'Thiago',
      tag: 'Degradê e social',
      foto: 'assets/img/equipe/thiago.webp',
      avatar: 'assets/img/equipe/thiago-avatar.webp',
      fotoAlt: 'Thiago, barbeiro, de braços cruzados, camiseta e avental pretos',
      whatsapp: '',
      pausas: [{ inicio: '13:00', fim: '14:00', rotulo: 'Almoço' }],
    },
    {
      id: '6f1c2a4e-1b7d-4c55-9a10-0a1b2c3d4e02',
      nome: 'Seu Valdir',
      tag: 'Barba e navalha',
      foto: 'assets/img/equipe/valdir.webp',
      avatar: 'assets/img/equipe/valdir-avatar.webp',
      fotoAlt: 'Seu Valdir, barbeiro grisalho de barba, camisa preta e avental de couro',
      whatsapp: '',
      pausas: [{ inicio: '12:00', fim: '13:00', rotulo: 'Almoço' }],
    },
    {
      id: '6f1c2a4e-1b7d-4c55-9a10-0a1b2c3d4e03',
      nome: 'Léo',
      tag: 'Cacheados e crespos',
      foto: 'assets/img/equipe/leo.webp',
      avatar: 'assets/img/equipe/leo-avatar.webp',
      fotoAlt: 'Léo, barbeiro sorrindo, segurando máquina e tesoura',
      whatsapp: '',
      pausas: [],
    },
    {
      id: '6f1c2a4e-1b7d-4c55-9a10-0a1b2c3d4e04',
      nome: 'Davi',
      tag: 'Corte clássico',
      foto: 'assets/img/equipe/davi.webp',
      avatar: 'assets/img/equipe/davi-avatar.webp',
      fotoAlt: 'Davi, barbeiro sorrindo, segurando tesoura e pente',
      whatsapp: '',
      pausas: [{ inicio: '15:00', fim: '15:30', rotulo: 'Pausa' }],
    },
  ],

  // ---------- Serviços (sem preço no site; valores de exemplo só no painel) ----------
  // precoCentavos: valor de EXEMPLO, inteiro em centavos.
  servicos: [
    { id: 'a1e0c001-0000-4000-8000-000000000001', slug: 'corte', nome: 'Corte', duracaoMin: 30, precoCentavos: 5000, descricao: 'Máquina e tesoura, acabamento na navalha.' },
    { id: 'a1e0c001-0000-4000-8000-000000000002', slug: 'barba', nome: 'Barba', duracaoMin: 30, precoCentavos: 4000, descricao: 'Barba desenhada, toalha quente e navalha.' },
    { id: 'a1e0c001-0000-4000-8000-000000000003', slug: 'sobrancelha', nome: 'Sobrancelha', duracaoMin: 10, precoCentavos: 2000, descricao: 'Limpeza e alinhamento na navalha.' },
  ],

  // Combos: preço de exemplo da combinação (sai mais barato que a soma). servicos = slugs.
  // Combinação que não estiver aqui vale a soma dos serviços.
  combos: [
    { id: 'c0b0c001-0000-4000-8000-000000000001', servicos: ['corte', 'barba'], nome: 'Corte + Barba', precoCentavos: 8000 },
    { id: 'c0b0c001-0000-4000-8000-000000000002', servicos: ['corte', 'sobrancelha'], nome: 'Corte + Sobrancelha', precoCentavos: 6500 },
    { id: 'c0b0c001-0000-4000-8000-000000000003', servicos: ['barba', 'sobrancelha'], nome: 'Barba + Sobrancelha', precoCentavos: 5500 },
    { id: 'c0b0c001-0000-4000-8000-000000000004', servicos: ['corte', 'barba', 'sobrancelha'], nome: 'Completo', precoCentavos: 9500 },
  ],

  // ---------- Galeria (fotos ilustrativas) ----------
  galeria: [
    { src: 'assets/img/galeria/galeria-01.webp', width: 478, height: 638, rotulo: 'Degradê alto', alt: 'Corte curto com laterais e nuca bem baixas, topo penteado para trás, cliente de perfil' },
    { src: 'assets/img/galeria/corte-cacheado-topo.webp', width: 600, height: 800, rotulo: 'Cachos no topo', alt: 'Cabelo cacheado volumoso no topo com laterais curtas, homem de barba' },
    { src: 'assets/img/galeria/galeria-03.webp', width: 444, height: 592, rotulo: 'Risco e barba', alt: 'Corte com laterais baixas e risco lateral, barba alinhada' },
    { src: 'assets/img/galeria/corte-liso-perfil.webp', width: 600, height: 800, rotulo: 'Social', alt: 'Cabelo liso curto penteado para o lado, laterais baixas, cliente de perfil' },
    { src: 'assets/img/galeria/galeria-02.webp', width: 387, height: 516, rotulo: 'Desenho na nuca', alt: 'Nuca com degradê e desenho de linhas curvas feito na máquina' },
    { src: 'assets/img/galeria/corte-crespo-capa.webp', width: 600, height: 800, rotulo: 'Crespo baixo', alt: 'Cabelo crespo curto e alinhado, cliente de barba sorrindo na cadeira' },
  ],

  // ---------- Só da demonstração ----------
  demo: {
    pin: '1234',
    horaSimulada: '14:00', // "agora" simulado no dia da demo
    chaveStorage: 'casanobre.demo.v1',
  },
});

// ---------- Ajudas de leitura (puras) ----------
export const barbeiroPorId = (id) => CASA.equipe.find((b) => b.id === id) || null;
export const servicoPorSlug = (slug) => CASA.servicos.find((s) => s.slug === slug) || null;
export const servicoPorId = (id) => CASA.servicos.find((s) => s.id === id) || null;

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
// Valores sempre em centavos (inteiro) nos dados; só viram reais na tela.
export const formatarCentavos = (c) => BRL.format((Number(c) || 0) / 100);
