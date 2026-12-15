/**
 * Every catalogue exercise has a picture of its own.
 *
 * Exercise art lives in two generated registries keyed by catalogue id: the
 * drawings (`src/data/exerciseArt.ts`, from scripts/image-assets/mapping.py)
 * and the photos (`src/data/exercisePhotos.ts`, from
 * scripts/image-assets/build_exercise_photos.py). Neither is checked against
 * `exercises.json` by the type system, so an exercise added to the catalogue
 * without art would quietly fall back to its muscle group's photo, and a
 * renamed id would quietly orphan its art. Both fail here instead.
 */

import catalogueJson from '@/data/exercises.json';
import { EXERCISE_ART } from '@/data/exerciseArt';
import { EXERCISE_PHOTOS } from '@/data/exercisePhotos';

const ids = (catalogueJson as { exercises: { id: string }[] }).exercises.map((e) => e.id);

describe('exercise images', () => {
  it('gives every catalogue exercise a drawing or a photo', () => {
    const missing = ids.filter((id) => !EXERCISE_ART[id] && !EXERCISE_PHOTOS[id]);
    expect(missing).toEqual([]);
  });

  it('gives no exercise both, so the card and the exercise screen agree', () => {
    const both = ids.filter((id) => EXERCISE_ART[id] && EXERCISE_PHOTOS[id]);
    expect(both).toEqual([]);
  });

  it('registers art only under catalogue ids', () => {
    const known = new Set(ids);
    const unknown = [...Object.keys(EXERCISE_ART), ...Object.keys(EXERCISE_PHOTOS)].filter(
      (id) => !known.has(id),
    );
    expect(unknown).toEqual([]);
  });

  it('gives every drawing a finish frame and a sane aspect ratio', () => {
    for (const [id, art] of Object.entries(EXERCISE_ART)) {
      expect({ id, end: !!art.end }).toEqual({ id, end: true });
      expect(art.aspect).toBeGreaterThan(0.2);
      expect(art.aspect).toBeLessThan(5);
    }
  });

  it('credits every photo with its photographer and Pexels page', () => {
    for (const [id, photo] of Object.entries(EXERCISE_PHOTOS)) {
      expect({ id, card: !!photo.card, wide: !!photo.wide }).toEqual({ id, card: true, wide: true });
      expect(photo.credit.author.trim()).not.toBe('');
      expect(photo.credit.url).toMatch(/^https:\/\/www\.pexels\.com\/photo\/[a-z0-9-]+-\d+\/$/);
    }
  });
});
