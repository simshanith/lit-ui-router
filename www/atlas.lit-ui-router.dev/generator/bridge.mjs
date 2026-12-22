// The bridge: the Navigation API location that a package holds on core and ui-router-runtime opens on a
// door of its own. Sheet 2G, sheet 11, and the location slice tell it from this one reading of the plate.
import { readFileSync } from 'node:fs';

const PLATE = JSON.parse(readFileSync(new URL('../data/census-machines.json', import.meta.url), 'utf8'));
const fail = (msg) => { throw new Error(`bridge: ${msg}`); };
const { bridge } = PLATE;
const member = (name) => PLATE.members.find((m) => m.name === name) ?? fail(`census-machines.json has no ${name} row`);
const PLUGIN = member(bridge.package), RUNTIME = member('ui-router-runtime');
const CORE = PLATE.machines.find((m) => m.key === 'core');

if (PLUGIN.peer.core.tie !== 'required' || PLUGIN.stand !== 'types') fail(`the copy says ${PLUGIN.name} requires core and stands there on types alone; the plate says ${PLUGIN.peer.core.tie} and ${PLUGIN.stand}`);
if (bridge.core !== CORE.version.split('.')[0]) fail(`the runtime's README names core ${bridge.core} and the plate's core is ${CORE.version}`);
if (!RUNTIME.doors.some((d) => d.door === bridge.runtimeDoor)) fail(`the runtime opens no ${bridge.runtimeDoor}`);
if (bridge.loads.runtime || bridge.loads.package) fail(`the copy says neither package loads the other, and the plate counts ${JSON.stringify(bridge.loads)}`);
if (PLUGIN.specs.files.length !== 1) fail(`the copy says one spec file runs on a runtime router, and ${PLUGIN.specs.files.length} do`);

export const BRIDGE = {
  name: PLUGIN.name, core: bridge.core, door: bridge.runtimeDoor, specs: PLUGIN.specs.files.length,
  readme: `https://github.com/simshanith/lit-ui-router/blob/main/${bridge.source.file}`,
};
