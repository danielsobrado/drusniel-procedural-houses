import type { App } from '../app/App';
import { boxOf } from '../engine/HouseScene';
import { lookOf, paletteOf, startProject, withPreset } from '../app/Project';
import { HOUSE_PRESETS } from '../library/presets';
import { labRecipe } from '../app/labRecipe';
import { createHouseBuilder } from '../library/three/index';

const PIXELS = 224;
const WORKERS = 4;

/**
 * Pictures designs and hands each picture to the dev server, which keeps it in public/thumbnails.
 * `only` is empty for all, `missing` for those without a picture, or a list of ids.
 */
export async function renderThumbnails(app: App, only: string): Promise<void> {
  const { stage, house } = app.tools;
  const kept = only === 'missing' ? await (await fetch('/__thumbnail/')).json() as string[] : [];
  const wanted = HOUSE_PRESETS.filter(({ id }) => only === '' || (only === 'missing' ? !kept.includes(id) : only.split(',').includes(id)));
  const builder = createHouseBuilder({ createWorker: () => new Worker(new URL('../library/worker.ts', import.meta.url), { type: 'module' }), workers: WORKERS });
  const recipes = wanted.map(({ id }) => ({ id, recipe: labRecipe(id) }));
  stage.renderer.setAnimationLoop(null);
  const start = startProject();
  let left = recipes.length;
  // Built several at a time, pictured one at a time.
  let camera: Promise<void> = Promise.resolve();
  await Promise.all(recipes.map(async ({ id, recipe }) => {
    const [mesh] = await builder.build(recipe);
    camera = camera.then(async () => {
      // Each in the weather of its own land.
      const project = withPreset(start, id);
      stage.setLook({ ...project.scene, ...lookOf('morning'), figure: false }, paletteOf(project));
      house.present(recipe, mesh as NonNullable<typeof mesh>);
      house.settle();
      const picture = await stage.portrait(boxOf(mesh as NonNullable<typeof mesh>), PIXELS);
      const answer = await fetch(`/__thumbnail/${id}`, { method: 'POST', body: picture });
      if (!answer.ok) throw new Error(`The picture of ${id} was not kept.`);
      left -= 1;
      document.title = left > 0 ? `${left} pictures left` : 'Pictures done';
    });
    await camera;
  }));
  builder.dispose();
}
