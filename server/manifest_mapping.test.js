import assert from 'assert';

function sampleToPageTile({ realSec, dayStart = 0, sampleIntervalSec = 2, tilesPerPage = 10 }) {
  const sampleIndex = Math.round((realSec - dayStart) / sampleIntervalSec);
  const pageIndex = Math.floor(sampleIndex / tilesPerPage);
  const tileIndex = sampleIndex % tilesPerPage;
  return { sampleIndex, pageIndex, tileIndex };
}

// Basic assertions
(function run() {
  console.log('Running manifest mapping tests...');

  // simple progress: every 2s, tilesPerPage=10 -> page changes after 20s
  let r = sampleToPageTile({ realSec: 0 });
  assert.strictEqual(r.sampleIndex, 0);
  assert.strictEqual(r.pageIndex, 0);
  assert.strictEqual(r.tileIndex, 0);

  r = sampleToPageTile({ realSec: 19 }); // ~sampleIndex 10
  assert.strictEqual(r.sampleIndex, 10);
  assert.strictEqual(r.pageIndex, 1);
  assert.strictEqual(r.tileIndex, 0);

  r = sampleToPageTile({ realSec: 21 }); // ~sampleIndex 10
  assert.strictEqual(r.sampleIndex, 11);
  assert.strictEqual(r.pageIndex, 1);
  assert.strictEqual(r.tileIndex, 1);

  // arbitrary dayStart
  r = sampleToPageTile({ realSec: 3600 + 5, dayStart: 3600, sampleIntervalSec: 5, tilesPerPage: 8 });
  assert.strictEqual(r.sampleIndex, 1);
  assert.strictEqual(r.pageIndex, 0);
  assert.strictEqual(r.tileIndex, 1);

  // manifest pages calculation sanity
  function pagesForFrames(framesCount, tilesPerPage) {
    return Math.ceil(framesCount / tilesPerPage);
  }
  assert.strictEqual(pagesForFrames(0, 10), 0);
  assert.strictEqual(pagesForFrames(1, 10), 1);
  assert.strictEqual(pagesForFrames(10, 10), 1);
  assert.strictEqual(pagesForFrames(11, 10), 2);

  console.log('All manifest mapping tests passed.');
})();
