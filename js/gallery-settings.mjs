export const minGalleryCount = 4;
export const maxGalleryCount = 20;

export const galleryStyles = {
    mosaic: 'Мозаика',
    wide: 'Широкие карточки',
    tall: 'Высокие карточки',
};

export function validGalleryCount(count) {
    return count === null || (Number.isInteger(count) && count >= minGalleryCount && count <= maxGalleryCount);
}

export function gallerySettings(settings, collection, countOverride) {
    const profile = settings?.[collection];
    const count = countOverride === undefined ? profile?.count ?? null : countOverride;
    const limit = validGalleryCount(count) ? count : null;
    const style = profile?.styles?.[limit ?? 'auto'];
    return { count: limit, style: Object.hasOwn(galleryStyles, style) ? style : 'mosaic' };
}
