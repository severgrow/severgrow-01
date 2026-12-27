// face-down.ts on the iPhone's browser engine.
process.env.PW_ENGINE = 'webkit';
await import('./face-down.js');
export {};
