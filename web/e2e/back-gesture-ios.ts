// The phone Back gesture on the iPhone engine (WebKit): the same checks as back-gesture.ts.
process.env.PW_ENGINE = 'webkit';
await import('./back-gesture.js');

export {};
