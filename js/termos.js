// Página /termos/: modelo editável de Termos de Serviço com o nome da barbearia (?nome=)
// e as regras de js/config.js (tolerância de atraso, antecedência, data).

import { CONFIG } from './config.js?v=8';
import { resolveBranding } from './branding.js?v=8';
import { applyBranding, mountDemoBanner, safeSession, siteBase, markReady } from './ui.js?v=8';
import { mountGbaFooter } from './gba.js?v=8';

const branding = resolveBranding({ search: window.location.search, session: safeSession() });
const base = siteBase();
applyBranding(branding);
mountDemoBanner({ current: 'termos', branding, base });

const [y, m, d] = CONFIG.terms.updatedAt.split('-');
const values = {
  late: String(CONFIG.terms.lateToleranceMin),
  notice: String(CONFIG.terms.cancelNoticeHours),
  updated: `${d}/${m}/${y}`,
  address: branding.custom.bairro ? `${branding.neighborhood} · endereço da barbearia` : CONFIG.shop.address,
  whatsapp: CONFIG.shop.whatsappDisplay,
};
for (const el of document.querySelectorAll('[data-terms]')) el.textContent = values[el.dataset.terms] ?? el.textContent;

mountGbaFooter({ branding, base });
markReady();
