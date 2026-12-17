// Página /termos/: modelo editável, com o nome e os dados da casa vindos de js/casa.config.js.
import { aplicarIdentidade, barraDemo, prontoParaUso, siteBase } from './ui.js';
import { mountGbaFooter } from './gba.js';

const base = siteBase();
aplicarIdentidade(base);
barraDemo({ atual: 'termos', base });
mountGbaFooter({ base });
prontoParaUso();
