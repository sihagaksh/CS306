import fs from 'fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync('stm.html', 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/' });

global.document = dom.window.document;
global.window = dom.window;

// Import the module dynamically to let the DOM be set up first
try {
  const { init } = await import('./stm-ui.js');
  init();
  console.log("SUCCESS");
} catch (e) {
  console.error("ERROR CAUGHT:");
  console.error(e);
}
