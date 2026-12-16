// The desktop mouse and keyboard on WebKit, the engine of Safari on a Mac: the same checks as
// desktop-input.ts (and, on WebKit, that the big-screen zoom stays off: player/big-ui.ts).
process.env.PW_ENGINE = 'webkit';
await import('./desktop-input.js');

export {};
