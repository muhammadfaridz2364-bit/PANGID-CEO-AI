import type { RoomId } from '../../shared/agents';
import type { Furniture, RoomGeo } from './map';

export type AddFurniture = (
  room: RoomId,
  type: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: Partial<Furniture>,
) => void;

export interface RoomModule {
  key: string;
  room: RoomGeo;
  furnish: (add: AddFurniture) => void;
}

/**
 * Office expansion modules.
 * Add a new room here (footprint + furniture) and the 2D grid map, 3D walls,
 * floors, labels and collisions are generated automatically.
 */
export const EXTENSION_MODULES: RoomModule[] = [
  {
    key: 'sky-garden',
    room: { id: 'garden', name: 'SKY GARDEN', x: 2, y: 59, w: 18, h: 15, floor: 'tile', accent: '#8bf0c6' },
    furnish: (add) => {
      const ix = 3;
      const iy = 60;
      add('garden', 'plantTall', ix + 1, iy + 1, 1, 1);
      add('garden', 'plantTall', ix + 14, iy + 1, 1, 1);
      add('garden', 'plantTall', ix + 1, iy + 11, 1, 1);
      add('garden', 'plantTall', ix + 14, iy + 11, 1, 1);
      add('garden', 'plant', ix + 5, iy + 1, 1, 1);
      add('garden', 'plant', ix + 11, iy + 1, 1, 1);
      add('garden', 'plant', ix + 8, iy + 12, 1, 1);
      add('garden', 'bench', ix + 5, iy + 4, 3, 1);
      add('garden', 'bench', ix + 5, iy + 9, 3, 1);
      add('garden', 'coffeeTable', ix + 8, iy + 6, 2, 1);
      add('garden', 'lamp', ix + 12, iy + 6, 1, 1);
      add('garden', 'rug', ix + 4, iy + 5, 8, 4, { solid: false });
      add('garden', 'sofa', ix + 1, iy + 7, 3, 2);
    },
  },
  {
    key: 'training-room',
    room: { id: 'training', name: 'TRAINING ROOM', x: 24, y: 59, w: 19, h: 15, floor: 'grid', accent: '#58a6ff' },
    furnish: (add) => {
      const ix = 25;
      const iy = 60;
      add('training', 'holoScreen', ix + 4, iy, 7, 1, {
        interaction: { kind: 'page', page: 'meeting' },
        label: 'Training Screen',
      });
      add('training', 'whiteboard', ix + 13, iy, 4, 1);
      add('training', 'desk', ix + 2, iy + 3, 4, 2);
      add('training', 'chair', ix + 3, iy + 2, 1, 1, { solid: false });
      add('training', 'desk', ix + 7, iy + 3, 4, 2);
      add('training', 'chair', ix + 8, iy + 2, 1, 1, { solid: false });
      add('training', 'desk', ix + 2, iy + 8, 4, 2);
      add('training', 'chair', ix + 3, iy + 7, 1, 1, { solid: false });
      add('training', 'desk', ix + 7, iy + 8, 4, 2);
      add('training', 'chair', ix + 8, iy + 7, 1, 1, { solid: false });
      add('training', 'rug', ix + 2, iy + 6, 9, 1, { solid: false });
      add('training', 'plantTall', ix + 14, iy + 9, 1, 1);
      add('training', 'plant', ix + 1, iy + 12, 1, 1);
    },
  },
  {
    key: 'ai-lab',
    room: { id: 'lab', name: 'AI LAB', x: 47, y: 59, w: 19, h: 15, floor: 'concrete', accent: '#38e8ff' },
    furnish: (add) => {
      const ix = 48;
      const iy = 60;
      add('lab', 'serverRack', ix + 1, iy + 1, 2, 2);
      add('lab', 'serverRack', ix + 4, iy + 1, 2, 2);
      add('lab', 'serverRack', ix + 14, iy + 1, 2, 2);
      add('lab', 'console', ix + 8, iy + 2, 3, 1);
      add('lab', 'holoTable', ix + 6, iy + 6, 4, 2, {
        interaction: { kind: 'page', page: 'command' },
        label: 'AI Test Bench',
      });
      add('lab', 'cabinet', ix + 1, iy + 9, 4, 1);
      add('lab', 'desk', ix + 10, iy + 8, 4, 2);
      add('lab', 'chair', ix + 11, iy + 7, 1, 1, { solid: false });
      add('lab', 'lamp', ix + 15, iy + 7, 1, 1);
      add('lab', 'plant', ix + 15, iy + 12, 1, 1);
      add('lab', 'rug', ix + 5, iy + 10, 7, 2, { solid: false });
    },
  },
  {
    key: 'media-studio',
    room: { id: 'studio', name: 'MEDIA STUDIO', x: 70, y: 59, w: 17, h: 15, floor: 'wood', accent: '#ff7ac8' },
    furnish: (add) => {
      const ix = 71;
      const iy = 60;
      add('studio', 'moodboard', ix + 4, iy, 6, 1);
      add('studio', 'cameraRig', ix + 14, iy + 1, 1, 1);
      add('studio', 'softbox', ix + 14, iy + 6, 1, 1);
      add('studio', 'desk', ix + 1, iy + 3, 4, 2);
      add('studio', 'chair', ix + 2, iy + 2, 1, 1, { solid: false });
      add('studio', 'desk', ix + 6, iy + 3, 4, 2);
      add('studio', 'chair', ix + 7, iy + 2, 1, 1, { solid: false });
      add('studio', 'cabinet', ix + 12, iy + 3, 2, 2);
      add('studio', 'audioRack', ix + 13, iy + 11, 2, 1, {
        interaction: { kind: 'object', message: 'Audio rack siap: mixer, monitor near-field, dan metering aktif.' },
        label: 'Audio Rack',
      });
      add('studio', 'micBoom', ix + 10, iy + 6, 1, 1);
      add('studio', 'sofa', ix + 1, iy + 9, 4, 2);
      add('studio', 'armchair', ix + 7, iy + 9, 2, 2);
      add('studio', 'lamp', ix + 11, iy + 9, 1, 1);
      add('studio', 'plantTall', ix + 12, iy + 9, 1, 1);
      add('studio', 'rug', ix + 5, iy + 7, 6, 3, { solid: false });
    },
  },
];
