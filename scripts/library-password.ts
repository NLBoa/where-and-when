/** Prints the library page's password, or says how to choose one: npm run library-password */
import { libraryPassword } from '../server/net/password.ts';
import { folders } from '../server/settings.ts';

console.log(libraryPassword(folders().envFile) ?? 'There is no password yet. Open /setup in the game to choose one.');
