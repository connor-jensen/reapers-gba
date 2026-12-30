// Runs on the browser's sound thread: plays what player.js sends, in order, and reports how much it has played.
class Out extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.at = 0; this.played = 0; this.port.onmessage = e => { if (e.data === 0) { this.q = []; this.at = 0; } else this.q.push(e.data); }; }
  process(_, [[l, r]]) {
    let i = 0;
    while (i < l.length && this.q.length) {
      const s = this.q[0];
      while (i < l.length && this.at < s.length) { l[i] = s[this.at] / 32768; r[i++] = s[this.at + 1] / 32768; this.at += 2; }
      if (this.at >= s.length) { this.q.shift(); this.at = 0; }
    }
    this.played += i;
    this.port.postMessage([this.played, i < l.length]);
    return true;
  }
}
registerProcessor('out', Out);
