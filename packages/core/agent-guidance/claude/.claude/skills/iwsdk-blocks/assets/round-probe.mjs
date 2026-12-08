// Plays one round of a blocks-based game through the __iwsdkBlocks test hooks.
// Run with: npx @iwsdk/cli browser run round-probe.mjs
export default async function run({ frame, page }) {
  const target = frame ?? page;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 60; i++) {
    const ready = await target
      .evaluate(() => Boolean(globalThis.__iwsdkBlocks?.game?.entity))
      .catch(() => false);
    if (ready) break;
    await sleep(500);
  }
  const read = () =>
    target.evaluate(() => {
      const blocks = globalThis.__iwsdkBlocks ?? {};
      return {
        phase: blocks.game?.phase,
        liveTargets: blocks.targets?.live?.(),
        score: blocks.score?.(),
      };
    });
  const result = { before: await read() };
  await target.evaluate(() => globalThis.__iwsdkBlocks.game.start());
  await sleep(4000);
  result.afterSpawn = await read();
  let hits = 0;
  for (let i = 0; i < 12; i++) {
    const hit = await target.evaluate(() => {
      const blocks = globalThis.__iwsdkBlocks;
      if (blocks.thrower?.throwAtTarget?.(0.45)) return true;
      // Hoops, cups, buckets: drop a ball into the first goal zone.
      if (blocks.thrower?.drop?.()) return true;
      if (blocks.blaster) return blocks.blaster.shootNearest();
      return (blocks.targets?.hitAll?.() ?? 0) > 0;
    });
    if (hit) hits++;
    await sleep(400);
  }
  result.hits = hits;
  result.afterShots = await read();
  await target.evaluate(() => globalThis.__iwsdkBlocks.game.end('probe'));
  await sleep(500);
  result.afterEnd = await read();
  return result;
}
