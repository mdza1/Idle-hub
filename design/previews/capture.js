'use strict';
// Tira os prints das 3 previews: electron design/previews/capture.js
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const OUT = path.join(__dirname, 'png');
const PAGES = [['a-pokedex', 'A'], ['b-hud', 'B'], ['c-moderno', 'C']];
const SCREENS = [['grid', '1-todas'], ['panel', '2-conta'], ['overview', '3-resumo']];

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: 1440, height: 900, show: false, useContentSize: true, backgroundColor: '#000' });
  for (const [file, letter] of PAGES) {
    for (const [screen, label] of SCREENS) {
      await win.loadFile(path.join(__dirname, `${file}.html`), { query: { screen } });
      await new Promise((r) => setTimeout(r, 400));
      const img = await win.webContents.capturePage();
      const name = `${letter}-${label}.png`;
      fs.writeFileSync(path.join(OUT, name), img.toPNG());
      console.log('ok', name, img.getSize().width);
    }
  }
  app.quit();
});
