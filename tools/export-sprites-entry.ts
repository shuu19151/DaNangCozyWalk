import { createCharacterSpriteSheet, CLIP_OFFSETS } from '../src/engine/sprites';
import { createBoSpriteSheet, BO_CLIP_MAP } from '../src/engine/bo-sprite';

const player = createCharacterSpriteSheet('player');
const bo = createBoSpriteSheet();

(window as any).result = {
  trilam: { url: player.canvas.toDataURL(), clips: CLIP_OFFSETS },
  bo: { url: bo.canvas.toDataURL(), clips: BO_CLIP_MAP },
};
