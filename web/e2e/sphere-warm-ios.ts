// The planet's ground worked out early, on the iPhone engine (WebKit): the same checks as sphere-warm.ts.
process.env.PW_ENGINE = 'webkit';
await import('./sphere-warm.js');

export {};
