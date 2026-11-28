import * as accounts from './accounts.js';
import * as money from './money.js';
import * as tournaments from './tournaments.js';
import * as registrations from './registrations.js';
import * as matches from './matches.js';
import { shapes } from '../shapes.js';

const pickSpecs = module => Object.fromEntries(Object.entries(module).filter(([, value]) => value && typeof value === 'object' && value.root && value.read));

/** How each document shape (src/data/shapes.js) is read from and written to the normalized collections. */
export const specs = {
  ...pickSpecs(accounts), ...pickSpecs(money), ...pickSpecs(tournaments), ...pickSpecs(registrations), ...pickSpecs(matches),
};

const missing = Object.keys(shapes).filter(name => !specs[name]);
if (missing.length) throw new Error(`No storage mapping for: ${missing.join(', ')}`);
