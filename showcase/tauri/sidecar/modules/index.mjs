// Domain modules (directive B15): each its own file, tools and record scope in the vault; removable without
// touching the core. To remove one, delete its line here.
import * as content from './content.mjs';
import * as reselling from './reselling.mjs';
import * as trading from './trading.mjs';
export const MODULES = [{ id: 'trading', mod: trading }, { id: 'reselling', mod: reselling }, { id: 'content', mod: content }];
export const moduleTools = (vault) => MODULES.flatMap(({ mod }) => mod.tools(vault));
