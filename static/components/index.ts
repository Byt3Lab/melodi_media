// @ts-nocheck
/**
 * Registre des composants réactifs MelodiJS du module ``melodi_media``.
 */
import { MelodiMediaPicker } from './melodi-media-picker.js';

export const melodiMediaComponents = {
  'melodi-media-picker': MelodiMediaPicker,
  MelodiMediaPicker,
};

if (typeof window !== 'undefined') {
  window.melodi = window.melodi || {};
  if (typeof window.melodi.registerComponents === 'function') {
    window.melodi.registerComponents(melodiMediaComponents);
  } else {
    window.melodi.components = Object.assign(window.melodi.components || {}, melodiMediaComponents);
  }
}

export { MelodiMediaPicker };
export default melodiMediaComponents;
