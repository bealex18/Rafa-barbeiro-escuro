// Cenário de exemplo da demonstração (puro).
// Todas as datas são OFFSETS relativos a demoToday, nunca datas fixas,
// e sempre caem em dias abertos. Cada agendamento guarda uma lista de serviços.

import { CONFIG, servicesSummary } from './config.js?v=12';
import { addDays, sha256Hex } from './utils.js?v=12';
import { checkInterval, gridTimes, isOpenDay, openDaysFrom, openDayAtLeastDaysAgo } from './availability.js?v=12';

// Cliente de exemplo de "Meus cortes" (WhatsApp demo.sampleClientPhone, senha demo.sampleClientPin).
export const DEMO_PIN_CLIENT = 'c_joao';

// Hash da senha na DEMO (dados só no aparelho). No modo online quem faz o hash é o banco (bcrypt).
export function demoPinHash(clientId, pin) {
  return sha256Hex(`pin:${clientId}:${pin}`);
}

// [id, nome, telefone canônico]
const CLIENTS = [
  ['c_joao', 'João Pereira', '21999990000'],
  ['c_bruno', 'Bruno Santos', '21988110001'],
  ['c_diego', 'Diego Almeida', '21988110002'],
  ['c_felipe', 'Felipe Rocha', '21988110003'],
  ['c_gustavo', 'Gustavo Lima', '21988110004'],
  ['c_henrique', 'Henrique Souza', '21988110005'],
  ['c_igor', 'Igor Martins', '21988110006'],
  ['c_kaua', 'Kauã Ribeiro', '21988110007'],
  ['c_lucas', 'Lucas Fernandes', '21988110008'],
  ['c_matheus', 'Matheus Araújo', '21988110009'],
  ['c_paulo', 'Paulo Cardoso', '21988110010'],
  ['c_rodrigo', 'Rodrigo Barros', '21988110011'],
  ['c_sergio', 'Sérgio Nunes', '21988110012'],
  ['c_thiago', 'Thiago Moreira', '21988110013'],
  ['c_vinicius', 'Vinícius Dias', '21988110014'],
  ['c_wesley', 'Wesley Castro', '21988110015'],
  ['c_yuri', 'Yuri Teixeira', '21988110016'],
  ['c_alexandre', 'Alexandre Melo', '21988110017'],
  ['c_caio', 'Caio Batista', '21988110018'],
  ['c_daniel', 'Daniel Correia', '21988110019'],
  ['c_eduardo', 'Eduardo Pinto', '21988110020'],
  ['c_leandro', 'Leandro Costa', '21988110021'],
  // Clientes sumidos (> 30 dias sem vir, sem horário marcado)
  ['c_marcos', 'Marcos Vieira', '21988110022'],
  ['c_renato', 'Renato Gomes', '21988110023'],
  ['c_fabio', 'Fábio Monteiro', '21988110024'],
];

// Barbeiro autônomo: uma cadeira só, todo mundo marca com o mesmo barbeiro.
const B = CONFIG.barbers[0].id;
const C = ['corte'];
const BA = ['barba'];
const CB = ['corte', 'barba'];
const CS = ['corte', 'sobrancelha'];
const ALL = ['corte', 'barba', 'sobrancelha'];
const S = ['sobrancelha'];
const BS = ['barba', 'sobrancelha'];

// Agenda de hoje: [clienteId, hora, serviços, status]
const TODAY = [
  ['c_bruno', '09:00', C, 'atendido'],
  ['c_diego', '09:30', CB, 'marcado'],
  ['c_felipe', '10:30', CS, 'marcado'],
  ['c_gustavo', '11:30', S, 'marcado'],
  ['c_henrique', '13:00', C, 'marcado'],
  ['c_paulo', '13:30', C, 'faltou'],
  ['c_igor', '14:00', CB, 'marcado'],
  ['c_wesley', '15:00', C, 'cancelado'],
  ['c_kaua', '15:30', C, 'marcado'],
  ['c_lucas', '16:30', BA, 'marcado'],
  ['c_matheus', '18:00', ALL, 'marcado'],
];

// Próximos dias abertos: [índice do dia aberto (1 = amanhã), clienteId, hora, serviços]
const UPCOMING = [
  [1, 'c_alexandre', '10:00', C],
  [1, 'c_caio', '11:00', BS],
  [1, 'c_daniel', '14:00', CB],
  [2, 'c_rodrigo', '09:00', ALL],
  [3, 'c_thiago', '15:00', CS],
  // Depois da primeira semana: o painel mostra os 30 dias que o cliente pode marcar.
  [9, 'c_vinicius', '10:00', C],
  [15, 'c_yuri', '16:00', CB],
];

// Histórico (atendidos): [clienteId, dias atrás (mínimo), serviços]
const HISTORY = [
  ['c_joao', 12, CB],
  ['c_joao', 33, CB],
  ['c_joao', 56, C],
  ['c_eduardo', 20, C],
  ['c_eduardo', 44, C],
  ['c_leandro', 25, CB],
  ['c_bruno', 27, C],
  ['c_diego', 22, CB],
  ['c_felipe', 28, CS],
  ['c_henrique', 24, C],
  ['c_igor', 21, CB],
  ['c_sergio', 26, CB],
  ['c_marcos', 35, C],
  ['c_marcos', 62, C],
  ['c_renato', 48, BA],
  ['c_renato', 75, CB],
  ['c_fabio', 62, C],
  ['c_fabio', 90, C],
];

// Atendimentos concluídos nos dias anteriores DO MÊS, para "Atendimentos no mês" e
// "Arrecadado no mês" não aparecerem zerados. Ficam de fora o João (cliente de exemplo
// do reconhecimento) e os sumidos.
const MONTH_POOL = ['c_thiago', 'c_vinicius', 'c_yuri', 'c_wesley', 'c_kaua', 'c_lucas', 'c_paulo', 'c_sergio', 'c_eduardo', 'c_leandro', 'c_rodrigo', 'c_caio'];
const MONTH_SERVICES = [C, CB, BS, BA, CS, C, ALL, S, CB];
const MONTH_TIMES = ['09:30', '15:00'];

const HISTORY_TIMES = ['09:00', '10:00', '11:00', '14:00', '15:30', '17:00', '18:30'];

export function buildSeed(todayKey, config = CONFIG) {
  const clients = CLIENTS.map(([id, name, phone]) => ({ id, name, phone, createdAt: 'seed', ...(id === DEMO_PIN_CLIENT ? { pinHash: demoPinHash(id, config.demo.sampleClientPin) } : {}) }));
  const byId = Object.fromEntries(clients.map((c) => [c.id, c]));
  const appointments = [];

  let n = 0;
  const make = (clientId, key, time, services, status) => {
    const c = byId[clientId];
    const sum = servicesSummary(services, config);
    appointments.push({
      id: `seed_${++n}`,
      clientId,
      clientName: c.name,
      phone: c.phone,
      services: sum.ids,
      barberId: B,
      dateKey: key,
      time,
      duration: sum.duration,
      price: sum.price,
      priceFinal: sum.price,
      status,
      source: 'seed',
      isNew: false,
      notes: '',
      seenByBarber: true, // o cenário começa sem bolinhas de "novo" na agenda
      createdAt: 'seed',
    });
  };

  // Dias passados: usa o horário preferido; se já estiver ocupado, o primeiro livre do dia.
  const place = (clientId, key, prefer, services, status) => {
    const duration = servicesSummary(services, config).duration;
    const fits = (time) => checkInterval({ barberId: B, dateKey: key, time, duration, appointments, config }).ok;
    const time = fits(prefer) ? prefer : gridTimes(config).find(fits);
    if (time) make(clientId, key, time, services, status);
  };

  for (const [cid, time, svc, status] of TODAY) make(cid, todayKey, time, svc, status);

  const ahead = openDaysFrom(todayKey, 16, config);
  for (const [idx, cid, time, svc] of UPCOMING) make(cid, ahead[idx], time, svc, 'marcado');

  HISTORY.forEach(([cid, daysAgo, svc], i) => {
    place(cid, openDayAtLeastDaysAgo(todayKey, daysAgo, config), HISTORY_TIMES[i % HISTORY_TIMES.length], svc, 'atendido');
  });

  let m = 0;
  for (let key = `${todayKey.slice(0, 8)}01`; key < todayKey; key = addDays(key, 1)) {
    if (!isOpenDay(key, config)) continue;
    for (const time of MONTH_TIMES) {
      place(MONTH_POOL[m % MONTH_POOL.length], key, time, MONTH_SERVICES[m % MONTH_SERVICES.length], 'atendido');
      m++;
    }
  }

  return { clients, appointments };
}
