/**
 * What the game's key must be allowed to do in Immich. The server checks these, and the setup and library pages list
 * them.
 */
export const NEEDED_PERMISSIONS = ['asset.read', 'asset.view', 'person.read', 'face.read'];
/** Lets players keep full-size photos from Memory Lane. Without it they get the game's own copy. */
export const DOWNLOAD_PERMISSION = 'asset.download';
