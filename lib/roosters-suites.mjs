import {
  roostersDecrementPlaybook,
  roostersNegativeAuthPlaybook,
  roostersPlaybook,
  roostersQuantityPlaybook,
  roostersRemoveLastItemPlaybook,
} from './roosters-playbook.mjs';

// Web launchers accept only these fixed, reviewed suite definitions.
export const roostersSuites = {
  smoke: [
    ['guest-checkout', roostersPlaybook],
  ],
  negative: [
    ['empty-phone', roostersNegativeAuthPlaybook],
  ],
  regression: [
    ['guest-checkout', roostersPlaybook],
    ['quantity', roostersQuantityPlaybook],
    ['decrement', roostersDecrementPlaybook],
    ['remove-last-item', roostersRemoveLastItemPlaybook],
    ['empty-phone', roostersNegativeAuthPlaybook],
  ],
};

export function createRoostersSuite(name) {
  const suite = roostersSuites[name];
  if (!suite) return null;
  return suite.map(([id, factory]) => ({ id, playbook: factory() }));
}
