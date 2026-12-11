/** « Créer un contact »: its form, empty, or starting from a name typed in the spotlight, the label of the list it was made from, or starred when made from the favourites'. */
import { seedNewContact } from '../../app/store/contactsUi';
import { navigate } from '@shared/ui/router';
import { paths } from '../routes';

export function openNewContact(name = '', labelIds: readonly string[] = [], favorite = false): void {
  seedNewContact(name || labelIds.length > 0 || favorite ? { name, labelIds, favorite } : null);
  navigate(paths.newContact);
}
