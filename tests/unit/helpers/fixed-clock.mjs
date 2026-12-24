// Preloaded with `node --import` so a hook script sees a fixed "now" (KB_TEST_NOW, in ms).
const fixed = Number(process.env.KB_TEST_NOW);
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    if (args.length) super(...args);
    else super(fixed);
  }
  static now() {
    return fixed;
  }
};
