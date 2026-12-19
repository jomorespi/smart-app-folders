import Adw from 'gi://Adw';

import {ExtensionPreferences} from
    'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {CATEGORY_FOLDERS, getTranslatedFolderName} from './categoryFolders.js';

export default class SmartAppFoldersPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        const generalGroup = new Adw.PreferencesGroup({
            title: 'Organization',
        });
        const enabledRow = new Adw.SwitchRow({
            title: 'Organize the app grid automatically',
            subtitle: 'Turn this off to remove managed folders from the app grid.',
        });
        enabledRow.active = settings.get_boolean('enabled');
        enabledRow.connect('notify::active', () => {
            settings.set_boolean('enabled', enabledRow.active);
        });
        generalGroup.add(enabledRow);
        page.add(generalGroup);

        const categoriesGroup = new Adw.PreferencesGroup({
            title: 'Categories',
            description: 'Choose which application categories get a folder.',
        });
        const selectedCategories = new Set(settings.get_strv('categories'));

        for (const category of CATEGORY_FOLDERS) {
            const title = getTranslatedFolderName(category);
            const row = new Adw.SwitchRow({title});
            row.active = selectedCategories.has(category.id);
            row.connect('notify::active', () => {
                const categories = new Set(settings.get_strv('categories'));
                if (row.active)
                    categories.add(category.id);
                else
                    categories.delete(category.id);

                settings.set_strv(
                    'categories',
                    CATEGORY_FOLDERS
                        .filter(item => categories.has(item.id))
                        .map(item => item.id)
                );
            });
            categoriesGroup.add(row);
        }

        page.add(categoriesGroup);
        window.add(page);
    }
}
