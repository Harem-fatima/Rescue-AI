// Display configuration. Backend emergency types come from Helpers.cpp (emergencyTypes[]), same order.
export const TYPES = [
  { name: 'Fire',              key: 'fire',     icon: 'fire',     color: '#ff7a3d', vehicle: 'firetruck' },
  { name: 'Medical',           key: 'medical',  icon: 'medical',  color: '#5ad1a0', vehicle: 'ambulance' },
  { name: 'Road Accident',     key: 'accident', icon: 'accident', color: '#ffc247', vehicle: 'rescue' },
  { name: 'Flood',             key: 'flood',    icon: 'flood',    color: '#5aa9e6', vehicle: 'rescue' },
  { name: 'Building Collapse', key: 'collapse', icon: 'collapse', color: '#c9c0ad', vehicle: 'rescue' },
  { name: 'Gas Leakage',       key: 'gas',      icon: 'gas',      color: '#c8d65a', vehicle: 'firetruck' },
  { name: 'Other',             key: 'other',    icon: 'other',    color: '#ff6b6b', vehicle: 'rescue' }
];
// Severity 1..5 is a heat ramp (amber to crimson). Intensity of the on-map effects also grows with severity,
// so the levels differ by more than colour alone.
export const SEV_COLORS = ['#e0a93b', '#ee8a3a', '#f0623a', '#ee3b3b', '#ff1f56'];
export const SEV_LABELS = ['Low', 'Moderate', 'High', 'Critical', 'Catastrophic'];
export const VEHICLE_LABEL = { firetruck: 'Fire engine', ambulance: 'Ambulance', rescue: 'Heavy rescue' };
// Backend teams have no vehicle type, so idle units get a default look by team index.
export const DEFAULT_UNIT = ['firetruck', 'ambulance', 'rescue', 'ambulance', 'rescue', 'firetruck'];

export const SIM = {
  cruiseSpeed: 26,      // m/s in the simulation (about 94 km/h) so demos stay watchable; real ETA uses realKmh below
  realKmh: 45,          // used only for the "real-world ETA" figure
  accel: 9,             // m/s^2
  onSceneSeconds: 12,   // simulated seconds spent working the incident before auto-resolve
  pollMs: 5000
};
// Incidents created by the demo tools (scenarios, live feed) carry this prefix inside the backend description,
// so they stay recognisable as simulated even after a page reload. The UI strips it and shows a SIM badge.
export const SIM_TAG = '[SIM] ';

export const OSRM = 'https://router.project-osrm.org';
export const TILES_URL = 'https://tiles.openfreemap.org/planet';
export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const FONT = ['Noto Sans Regular'];
