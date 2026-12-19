/* extension.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import {
    CATEGORY_FOLDERS,
    getFolderNameSettings,
    getTranslatedFolderName,
} from './categoryFolders.js';

const FOLDER_SCHEMA = 'org.gnome.desktop.app-folders.folder';
const FOLDER_SETTINGS_SCHEMA = 'org.gnome.desktop.app-folders';
const FOLDER_SETTINGS_PATH = '/org/gnome/desktop/app-folders/';
const MANAGED_FOLDER_PREFIX = 'smart-app-folders-';
const EXTENSION_SETTINGS = 'org.gnome.shell.extensions.smart-app-folders';

export default class SmartAppFoldersExtension extends Extension {
    enable() {
        this._appSystem = Shell.AppSystem.get_default();
        this._settings = this.getSettings(EXTENSION_SETTINGS);
        this._folderSettings = new Gio.Settings({
            schema_id: FOLDER_SETTINGS_SCHEMA,
            path: FOLDER_SETTINGS_PATH,
        });

        this._installedChangedId =
            this._appSystem.connect('installed-changed', () => {
                this._scanApplications();
            });
        this._folderSettingsChangedId =
            this._folderSettings.connect('changed::folder-children', () => {
                this._scanApplications();
            });
        this._preferencesChangedIds = [
            this._settings.connect('changed::enabled', () => this._scanApplications()),
            this._settings.connect('changed::categories', () => this._scanApplications()),
        ];

        console.log('[Smart App Folders] Extensió activada');

        this._scanApplications();
    }

    disable() {
        if (this._installedChangedId) {
            this._appSystem.disconnect(this._installedChangedId);
            this._installedChangedId = null;
        }

        if (this._folderSettingsChangedId) {
            this._folderSettings.disconnect(this._folderSettingsChangedId);
            this._folderSettingsChangedId = null;
        }

        for (const id of this._preferencesChangedIds ?? [])
            this._settings.disconnect(id);
        this._preferencesChangedIds = null;

        this._removeManagedFolders();
        this._settings = null;
        this._folderSettings = null;
        this._appSystem = null;

        console.log('[Smart App Folders] Extensió desactivada');
    }

    _scanApplications() {
        const applications = this._appSystem.get_installed();
        const results = [];

        for (const app of applications) {
            try {
                const id = app.get_id();

                if (!id || !app.should_show())
                    continue;

                const desktopInfo = Gio.DesktopAppInfo.new(id);

                if (!desktopInfo)
                    continue;

                const rawCategories = desktopInfo.get_categories() ?? '';

                const categories = rawCategories
                    .split(';')
                    .filter(category => category.length > 0);

                results.push({
                    name: app.get_name(),
                    id,
                    categories,
                });
            } catch (error) {
                console.error(
                    `[Smart App Folders] Error llegint una aplicació: ${error}`
                );
            }
        }

        results.sort((a, b) => a.name.localeCompare(b.name));

        console.log(
            `[Smart App Folders] Aplicacions detectades: ${results.length}`
        );

        this._syncFolders(results);

        for (const app of results) {
            console.log(
                `[Smart App Folders] ${app.name} | ${app.id} | ${app.categories.join(', ')}`
            );
        }
    }

    _syncFolders(applications) {
        const folderIds = this._folderSettings.get_strv('folder-children');
        const managedIds = new Set(
            folderIds.filter(id => id.startsWith(MANAGED_FOLDER_PREFIX))
        );
        if (!this._settings.get_boolean('enabled')) {
            this._setFolderChildren(folderIds.filter(id => !managedIds.has(id)));
            return;
        }

        const reservedAppIds = new Set();

        for (const folderId of folderIds) {
            if (managedIds.has(folderId))
                continue;

            const folderSettings = new Gio.Settings({
                schema_id: FOLDER_SCHEMA,
                path: `${FOLDER_SETTINGS_PATH}folders/${folderId}/`,
            });
            const folderApps = new Set(folderSettings.get_strv('apps'));
            const excludedApps = new Set(
                folderSettings.get_strv('excluded-apps')
            );
            const categories = folderSettings.get_strv('categories');
            const reservesCategories =
                folderSettings.get_string('name') !== '' &&
                categories.length > 0;

            for (const app of applications) {
                if (!excludedApps.has(app.id) &&
                    (folderApps.has(app.id) ||
                     (reservesCategories &&
                      categories.some(category => app.categories.includes(category)))))
                    reservedAppIds.add(app.id);
            }
        }

        const assignedAppIds = new Set(reservedAppIds);
        const activeFolders = new Map();
        const selectedCategories = new Set(
            this._settings.get_strv('categories')
        );

        for (const rule of CATEGORY_FOLDERS) {
            if (!selectedCategories.has(rule.id))
                continue;

            const matchingApps = applications
                .filter(app => !assignedAppIds.has(app.id) &&
                    rule.categories.some(category => app.categories.includes(category)))
                .map(app => app.id);

            const folderId = `${MANAGED_FOLDER_PREFIX}${rule.id}`;
            if (matchingApps.length < 2 && !managedIds.has(folderId))
                continue;

            if (!this._ensureFolder(folderId, rule, applications))
                return;

            const settings = new Gio.Settings({
                schema_id: FOLDER_SCHEMA,
                path: `${FOLDER_SETTINGS_PATH}folders/${folderId}/`,
            });
            const excludedApps = new Set(settings.get_strv('excluded-apps'));
            const folderMatches = matchingApps.filter(id => !excludedApps.has(id));
            if (folderMatches.length < 2 && !managedIds.has(folderId))
                continue;

            activeFolders.set(folderId, rule);
            folderMatches.forEach(id => assignedAppIds.add(id));
        }

        const updatedFolderIds = [
            ...activeFolders.keys(),
            ...folderIds.filter(id => !managedIds.has(id)),
        ];

        this._setFolderChildren(updatedFolderIds);

        console.log(
            `[Smart App Folders] Carpetes sincronitzades: ${activeFolders.size}`
        );
    }

    _ensureFolder(folderId, rule, applications) {
        const settings = new Gio.Settings({
            schema_id: FOLDER_SCHEMA,
            path: `${FOLDER_SETTINGS_PATH}folders/${folderId}/`,
        });

        const currentName = settings.get_string('name');
        const isNewFolder = currentName === '';
        const currentCategories = settings.get_strv('categories');
        const isLegacyFolder = currentCategories.length === 0;
        const currentApps = settings.get_strv('apps');
        const appCategories = new Map(
            applications.map(app => [app.id, app.categories])
        );
        const preservedApps = isLegacyFolder
            ? currentApps.filter(id =>
                !appCategories.get(id)?.some(category =>
                    rule.categories.includes(category)))
            : currentApps;

        const updates = [];
        const {name: folderName, translate} = getFolderNameSettings(rule);
        if (isNewFolder || currentCategories.length === 0) {
            updates.push(['categories', rule.categories]);
        }
        if (isNewFolder || preservedApps.length !== currentApps.length ||
            preservedApps.some((id, index) => id !== currentApps[index])) {
            updates.push(['apps', preservedApps]);
        }

        const isDefaultName = currentName === rule.directory ||
            currentName === rule.englishName ||
            rule.legacyNames.includes(currentName) ||
            currentName === getTranslatedFolderName(rule);
        if (isNewFolder) {
            updates.push(['name', folderName]);
            updates.push(['translate', translate]);
            updates.push(['excluded-apps', []]);
        } else if (isDefaultName &&
            (settings.get_string('name') !== folderName ||
             settings.get_boolean('translate') !== translate)) {
            updates.push(['name', folderName]);
            updates.push(['translate', translate]);
        }

        if (updates.length === 0)
            return true;

        settings.delay();
        for (const [key, value] of updates) {
            const variant = key === 'name'
                ? new GLib.Variant('s', value)
                : key === 'translate'
                    ? new GLib.Variant('b', value)
                    : new GLib.Variant('as', value);
            if (!settings.is_writable(key) ||
                !settings.set_value(key, variant)) {
                settings.revert();
                console.error(
                    `[Smart App Folders] No s’ha pogut actualitzar la carpeta ${folderId} (${key})`
                );
                return false;
            }
        }
        settings.apply();

        return true;
    }

    _setFolderChildren(folderIds) {
        const currentIds = this._folderSettings.get_strv('folder-children');
        if (currentIds.length === folderIds.length &&
            currentIds.every((id, index) => id === folderIds[index]))
            return;

        if (!this._folderSettings.is_writable('folder-children') ||
            !this._folderSettings.set_strv('folder-children', folderIds)) {
            console.error(
                '[Smart App Folders] No s’han pogut desar les carpetes a GNOME'
            );
        }
    }

    _removeManagedFolders() {
        if (!this._folderSettings)
            return;

        const folderIds = this._folderSettings.get_strv('folder-children');
        this._setFolderChildren(
            folderIds.filter(id => !id.startsWith(MANAGED_FOLDER_PREFIX))
        );
    }
}
