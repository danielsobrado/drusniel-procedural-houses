import { LAB } from '../config/labConfig';
import { normalizeHouseRecipe, parseHouseRecipe, serializeHouseRecipe, type HouseLevel } from '../library/index';
import { createHouseObject, exportHouseGlb, exportWallsGlb, type ExportGlbOptions, type HouseBuilder, type WallObject } from '../library/three/index';
import { parseWalls, serializeWalls } from '../library/walls/index';
import { downloadBlob, downloadJson, readFileAsText } from '../utils/download';
import { normalizeProject, presetLabel, recipeOf, withCustom, withPreset, type Project } from './Project';
import { createShareLink } from './ShareLink';
import { builtWalls } from './walls';

const json = (text: string): Blob => new Blob([text], { type: 'application/json' });

/** Everything that leaves the Lab as a file or a link, and comes back. */
export class ProjectFiles {
  public constructor(private readonly builder: HouseBuilder, private readonly project: () => Project, private readonly walls: () => Promise<readonly WallObject[]>) {}

  public name(): string {
    const { mode, village, walls, custom, preset } = this.project();
    if (mode === 'village') return `${village.people}-village-${village.seed}`;
    if (mode === 'walls') return `walls-${walls.list.length}`;
    return `${custom ? 'house' : preset}-${recipeOf(this.project()).seed}`;
  }

  /** What to tell afterwards, or nothing. */
  public async share(): Promise<string> {
    const project = this.project();
    const link = await createShareLink(window.location.href, project);
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: project.mode === 'walls' ? 'Walls' : presetLabel(project), url: link }).catch((error: unknown) => {
        if ((error as DOMException).name !== 'AbortError') throw error;
      });
      return '';
    }
    await navigator.clipboard.writeText(link);
    return 'Link copied.';
  }

  public save(): void {
    downloadJson(this.project(), `${this.name()}.project.json`);
  }

  public saveRecipe(): void {
    const project = this.project();
    if (project.mode === 'walls') downloadBlob(json(serializeWalls(builtWalls(project.walls))), `${this.name()}.walls.json`);
    else downloadBlob(json(serializeHouseRecipe(recipeOf(project))), `${this.name()}.house.json`);
  }

  public async saveHouse(level: HouseLevel, options: ExportGlbOptions = {}): Promise<void> {
    const recipe = recipeOf(this.project());
    const house = createHouseObject(recipe, await this.builder.build(recipe, { levels: [level], ...(options.signal && { signal: options.signal }) }));
    try {
      downloadBlob(await exportHouseGlb(house, recipe, options), `${this.name()}-${level}${options.textures ? '-textured' : ''}.glb`);
    } finally {
      house.dispose();
    }
  }

  public async saveWalls(): Promise<void> {
    const walls = await this.walls();
    if (walls.length === 0) throw new Error('There are no walls to export yet.');
    downloadBlob(await exportWallsGlb(walls), `${this.name()}.glb`);
  }

  /** The project in a file: a whole one, a house recipe or walls. */
  public async open(file: File): Promise<Project> {
    const text = await readFileAsText(file);
    const present = this.project();
    const { format } = JSON.parse(text) as { format?: unknown };
    if (format === undefined) return normalizeProject(JSON.parse(text));
    if (format === 'drusniel-walls') return { ...present, mode: 'walls', walls: { ...present.walls, list: parseWalls(text), paths: [], terraces: [] } };
    return withCustom(withPreset({ ...present, mode: 'house' }, LAB.app.startPreset), normalizeHouseRecipe(parseHouseRecipe(text)));
  }
}
