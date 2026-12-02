/**
 * Entrada do `/kobi.js` servido ao celular (`phone.html`): empacotado em IIFE para `out/renderer/phone/kobi.js`
 * durante o build e entregue por `services/phone/server.ts`.
 */
import { registerKobiGlobal } from '../shared/kobi-mascot';

registerKobiGlobal();
