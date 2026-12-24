// rotation.ts on a tablet: a file of its own, so that phone and tablet are checked at the same time.
process.env.SIZES = '820x1180';
await import('./rotation.js');
export {};
