// The game's music on the iPhone engine (WebKit): the same checks as music.ts.
process.env.PW_ENGINE = 'webkit';
await import('./music.js');

export {};
