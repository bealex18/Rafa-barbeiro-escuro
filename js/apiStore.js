// ApiDataStore: STUB. Não é usado pela demonstração e não implementa backend.
// Serve de mapa para a versão de produção: mesma interface do LocalDataStore,
// trocando localStorage por chamadas HTTP autenticadas.

export class ApiDataStore {
  constructor({ baseUrl, getToken } = {}) {
    this.baseUrl = baseUrl;
    this.getToken = getToken;
  }

  // TODO: GET /appointments?date=AAAA-MM-DD&barber=id
  async getAppointments(_filter) {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: POST /appointments — o servidor revalida disponibilidade com trava (transação)
  // para dois clientes não pegarem o mesmo horário.
  async createAppointment(_input) {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: PATCH /appointments/:id { status } — só o barbeiro autenticado.
  async updateAppointmentStatus(_id, _status) {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: GET /availability?date=&service=&barber=
  async getAvailableSlots(_query) {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: GET /clients — exige login do barbeiro. Mostrar histórico só pelo
  // telefone exige verificação por código (OTP) antes.
  async getClients() {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: GET /finance?month=AAAA-MM — calculado no servidor com os preços reais.
  async getFinance() {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: GET /appointments?client=nome
  async searchAppointments(_query) {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // Em produção não existe.
  async resetDemo() {
    throw new Error('Reiniciar existe só na demonstração.');
  }

  // TODO: GET /settings
  async getSettings() {
    throw new Error('ApiDataStore não implementado (demo local).');
  }

  // TODO: PATCH /settings
  async updateSettings(_patch) {
    throw new Error('ApiDataStore não implementado (demo local).');
  }
}
