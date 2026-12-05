// The star backdrop on the iPhone engine (WebKit): the same checks as space-backdrop.ts.
process.env.PW_ENGINE = 'webkit';
await import('./space-backdrop.js');

export {};
