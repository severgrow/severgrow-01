import { describe, expect, it } from 'vitest';
import { pausesHalfWay, unpaused } from '../build/no-paused-module.js';

describe('no built file pauses half way (the iPhone engine freezes the next page)', () => {
  it('sees a wait outside every function, and only that', () => {
    expect(pausesHalfWay('import{a}from"./a.js";const b=await a();')).toBe(true);
    expect(pausesHalfWay('const f=async()=>{await g()};class A{static async m(){await 1}}f();')).toBe(false);
  });
  it('keeps the imports on top and moves the rest into one function', () => {
    const out = unpaused('import{a}from"./a.js";const b=await a();f(b);function f(x){g(x)}', 'main.js', [])!;
    expect(out).toBe('import{a}from"./a.js";\n(async()=>{const b=await a();f(b);function f(x){g(x)}\n})();\n');
    expect(pausesHalfWay(out)).toBe(false);
  });
  it('leaves other files alone', () => {
    expect(unpaused('export const a=1;', 'a.js', ['a'])).toBeNull();
  });
  it('fails the build when the file that waits is one others import from', () => {
    expect(() => unpaused('export const a=await b();', 'a.js', ['a'])).toThrow(/move the wait/);
  });
});
