// Configuração central da demonstração.
// Versão para BARBEIRO AUTÔNOMO: uma cadeira, um barbeiro.
// Tudo que muda de um barbeiro para outro fica aqui: nome, endereço,
// expediente, serviços, foto/slogan e contato comercial.
// Este arquivo é importado pelo navegador e pelos testes do Node (sem DOM).

export const CONFIG = Object.freeze({
  // Banco de dados online (Supabase). As duas vazias = modo demonstração (dados só no aparelho).
  // Preenchidas = modo online: agenda real, data e hora reais, login do barbeiro por e-mail.
  // Use SÓ a chave "anon public". NUNCA coloque aqui a chave service_role. Passo a passo: SETUP.md.
  backend: {
    supabaseUrl: 'https://oogydkpzucukyhkvlvrx.supabase.co',
    supabaseAnonKey: 'sb_publishable_Klrwk1CxL58Yu8cQH4_AiQ_uE7LYdfy',
  },

  // Fuso usado para "hoje" e "agora" no modo online (o banco usa o mesmo, em supabase/schema.sql).
  timeZone: 'America/Sao_Paulo',

  shop: {
    name: 'Rafa Barbeiro',
    neighborhood: 'Méier',
    city: 'Rio de Janeiro',
    // Endereço e coordenadas do mapa e dos botões "Como chegar". Troque os três juntos.
    // lat/lng: aproximados do Méier (endereço fictício por enquanto).
    address: 'Rua Dias da Cruz, 000 · Méier, Rio de Janeiro',
    lat: -22.9029,
    lng: -43.2803,
    addressNote: 'Endereço fictício',
    // WhatsApp FICTÍCIO do barbeiro. Nunca é usado como destinatário:
    // o botão do rodapé abre https://wa.me/?text=... sem número.
    whatsappDisplay: '(21) 90000-0000',
  },

  // 0 = domingo ... 6 = sábado. Terça a sábado.
  hours: {
    openDays: [2, 3, 4, 5, 6],
    open: '09:00',
    close: '20:00',
    breaks: [{ start: '12:00', end: '13:00', label: 'Almoço' }],
  },

  slotStepMinutes: 30,

  // Agendamento pelo site: o cliente marca de hoje até (bookingWindowDays - 1) dias corridos à frente.
  // O banco recusa o que estiver fora dessa janela (mesmo número em supabase/schema.sql).
  bookingWindowDays: 30,

  // Campo "Observações" do agendamento (opcional).
  notesMax: 300,

  // Senha do cliente para "Meus cortes" (só números), criada no primeiro agendamento.
  clientPin: { min: 4, max: 6, maxAttempts: 5, lockMinutes: 15, sessionDays: 90 },

  // price: valor INTERNO de exemplo do serviço sozinho, em reais. Aparece só no painel
  // ("valores de exemplo da demo"), nunca no site do cliente. Edite à vontade.
  services: [
    { id: 'corte', name: 'Corte', duration: 30, price: 40, description: 'Máquina e tesoura, com acabamento na navalha.' },
    { id: 'barba', name: 'Barba', duration: 25, price: 30, description: 'Barba aparada e contornada na navalha.' },
    { id: 'sobrancelha', name: 'Sobrancelha', duration: 10, price: 15, description: 'Limpeza da sobrancelha na navalha.' },
  ],

  // No agendamento o cliente pode juntar serviços (ex.: Corte + Barba), até este limite.
  maxServicesPerBooking: 3,

  // Preço de exemplo POR COMBINAÇÃO (o combo sai mais barato que a soma). Chave: ids na ordem
  // de services, unidos por '+'. Combinação fora da tabela = soma dos preços de cada serviço.
  comboPrices: {
    corte: 40,
    barba: 30,
    sobrancelha: 15,
    'corte+barba': 60,
    'corte+sobrancelha': 50,
    'barba+sobrancelha': 40,
    'corte+barba+sobrancelha': 70,
  },

  // Fotos da seção "Galeria" (carrossel). Lista única: o site só lê daqui, nada fixo no HTML.
  // Cada item: { src, alt, label (legenda, opcional), width, height }. src relativo à raiz do site.
  // WebP em preto e branco, largura máxima 900px, até 150 KB. width/height = tamanho real do arquivo
  // (evita o layout pular). Créditos em assets/img/CREDITS.md. Cada demo tem as suas.
  gallery: [
    { src: 'assets/img/galeria/galeria-01.webp', width: 478, height: 638, label: 'Fade alto', alt: 'Corte curto com laterais e nuca bem baixas, topo penteado para trás, cliente de perfil na cadeira' },
    { src: 'assets/img/galeria/galeria-02.webp', width: 387, height: 516, label: 'Freestyle', alt: 'Nuca com fade e desenho de linhas curvas feito na máquina, barbeiro segurando o topo do cabelo' },
    { src: 'assets/img/galeria/galeria-03.webp', width: 444, height: 592, label: 'Risco e barba', alt: 'Corte com laterais baixas e risco lateral, barba alinhada, cliente de capa preta olhando para o lado' },
    { src: 'assets/img/corte-liso-perfil.webp', width: 600, height: 800, label: 'Social liso', alt: 'Cabelo liso curto penteado para o lado, laterais baixas, cliente de perfil com capa preta' },
    { src: 'assets/img/corte-cacheado-topo.webp', width: 600, height: 800, label: 'Cacheado no topo', alt: 'Cabelo cacheado volumoso no topo com laterais curtas, homem de barba olhando para a câmera' },
    { src: 'assets/img/corte-crespo-capa.webp', width: 600, height: 800, label: 'Crespo baixo', alt: 'Cabelo crespo curto e alinhado, cliente de barba sorrindo de capa clara na cadeira' },
  ],

  // Um barbeiro só. O código aceita mais de um (vira a versão "barbearia"),
  // mas com um só o site esconde a escolha de profissional e o painel mostra uma coluna.
  // photo: avatar quadrado (painel). cutout: recorte de fundo transparente da seção
  // "Seu barbeiro" (.webp ou .png com transparência). Caminhos relativos à raiz do site.
  barbers: [
    {
      id: 'rafa',
      name: 'Rafa',
      specialty: 'Corte, barba e navalha',
      slogan: 'Uma cadeira, um barbeiro e o seu horário garantido.',
      photo: 'assets/img/barbeiro-rafa.webp',
      cutout: 'assets/img/barbeiro-solo.webp',
      photoAlt: 'Rafa, barbeiro, sorrindo, de avental preto, com tesoura e pente na mão',
      // WhatsApp REAL do barbeiro, só dígitos com DDI (ex.: '5521999999999'). Vazio na demo:
      // o botão "Avisar o barbeiro" abre o WhatsApp sem destinatário e avisa que é simulação.
      whatsapp: '',
    },
  ],

  // Decisão do dono do projeto: sem preço nas telas do cliente.
  // Os valores de services[].price aparecem só no painel.
  showPrices: false,

  contact: {
    // Número REAL do vendedor (B2B), só dígitos com DDI, ex.: '5521999999999'.
    // Vazio = o botão "Quero para o meu atendimento" fica oculto.
    salesWhatsapp: '',
  },

  demo: {
    // Botão "Painel do barbeiro" sempre à vista no topo do site (modo demonstração).
    // Na versão final, false: o painel só abre pelo endereço /painel/ e pela senha.
    showPanelLink: true,
    schemaVersion: 6, // mude quando o formato dos dados mudar (store.js migra o que der e descarta o resto)
    virtualTime: '09:30', // "agora" simulado sobre o dia da demo
    absentDays: 30, // mais que isso sem vir = cliente sumido
    pin: '1234',
    sampleClientPhone: '(21) 99999-0000', // cliente de exemplo para testar o reconhecimento
    sampleClientPin: '1234', // senha do cliente de exemplo em "Meus cortes" (só na demo)
  },

  // Regras usadas na página /termos/ (modelo editável).
  terms: {
    lateToleranceMin: 10, // tolerância de atraso
    cancelNoticeHours: 2, // antecedência para cancelar ou remarcar
    updatedAt: '2026-12-14', // data da última atualização dos termos
  },

  limits: {
    nameMax: 28,
    neighborhoodMax: 24,
  },
});

export const ACTIVE_STATUSES = Object.freeze(['marcado', 'atendido']);
export const STATUSES = Object.freeze(['marcado', 'atendido', 'cancelado', 'faltou']);

export function getService(id, config = CONFIG) {
  return config.services.find((s) => s.id === id) || null;
}

// Valida a escolha de serviços do agendamento: ao menos 1, no máximo maxServicesPerBooking,
// sem repetir e só ids existentes. Devolve os ids na ordem da configuração, ou null.
export function normalizeServiceIds(ids, config = CONFIG) {
  const list = Array.isArray(ids) ? ids : ids ? [ids] : [];
  if (!list.length || list.length > config.maxServicesPerBooking) return null;
  if (new Set(list).size !== list.length) return null;
  if (!list.every((id) => getService(id, config))) return null;
  return config.services.map((s) => s.id).filter((id) => list.includes(id));
}

// Identificador de uma combinação: ids na ordem da configuração, unidos por '+'.
export function comboKey(ids, config = CONFIG) {
  const list = Array.isArray(ids) ? ids : [ids];
  return config.services.map((s) => s.id).filter((id) => list.includes(id)).join('+');
}

// Preço de exemplo de uma combinação: o da tabela comboPrices ou, se faltar, a soma.
export function comboPrice(ids, config = CONFIG) {
  const key = comboKey(ids, config);
  const table = config.comboPrices || {};
  if (Number.isFinite(table[key])) return table[key];
  return key ? key.split('+').reduce((t, id) => t + (Number(getService(id, config)?.price) || 0), 0) : 0;
}

// Resumo de uma combinação de serviços: rótulo ("Corte + Barba"), duração (soma) e valor (tabela de combos).
export function servicesSummary(ids, config = CONFIG) {
  const wanted = Array.isArray(ids) ? ids : [ids];
  const list = config.services.filter((s) => wanted.includes(s.id));
  return {
    ids: list.map((s) => s.id),
    key: list.map((s) => s.id).join('+'),
    label: list.map((s) => s.name).join(' + '),
    duration: list.reduce((t, s) => t + s.duration, 0),
    price: list.length ? comboPrice(list.map((s) => s.id), config) : 0,
  };
}

// Todas as combinações possíveis (para o encaixe no painel), na ordem: 1 serviço, 2, 3.
export function serviceCombos(config = CONFIG) {
  const ids = config.services.map((s) => s.id);
  const out = [];
  for (let mask = 1; mask < 1 << ids.length; mask++) {
    const combo = ids.filter((_, i) => mask & (1 << i));
    if (combo.length <= config.maxServicesPerBooking) out.push(combo);
  }
  return out.sort((a, b) => a.length - b.length);
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function formatBRL(value) {
  return BRL.format(Number(value) || 0);
}

// Modo online: URL e chave anon do Supabase preenchidas. Senão, demonstração local.
export function isOnline(config = CONFIG) {
  return Boolean(String(config.backend?.supabaseUrl || '').trim() && String(config.backend?.supabaseAnonKey || '').trim());
}

export function getBarber(id, config = CONFIG) {
  return config.barbers.find((b) => b.id === id) || null;
}
