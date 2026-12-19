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

import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import {
    CATEGORY_FOLDERS,
    getMatchingAppIds,
    getFolderNameSettings,
    getTranslatedFolderName,
} from './categoryFolders.js';

const FOLDER_SCHEMA = 'org.gnome.desktop.app-folders.folder';
const FOLDER_SETTINGS_SCHEMA = 'org.gnome.desktop.app-folders';
const FOLDER_SETTINGS_PATH = '/org/gnome/desktop/app-folders/';
const MANAGED_FOLDER_PREFIX = 'smart-app-folders-';
const EXTENSION_SETTINGS = 'org.gnome.shell.extensions.smart-app-folders';
const SYNC_DEBOUNCE_MS = 400;
const MANAGED_FOLDER_IDS_KEY = 'managed-folder-ids';

export default class SmartAppFoldersExtension extends Extension {
    enable() {
        this._active = true;
        this._appSystem = Shell.AppSystem.get_default();
        this._settings = this.getSettings(EXTENSION_SETTINGS);
        this._folderSettings = new Gio.Settings({
            schema_id: FOLDER_SETTINGS_SCHEMA,
            path: FOLDER_SETTINGS_PATH,
        });

        this._installedChangedId =
            this._appSystem.connect('installed-changed', () => {
                this._scheduleSync();
            });
        this._folderSettingsChangedId =
            this._folderSettings.connect('changed::folder-children', () => {
                this._scheduleSync();
            });
        this._preferencesChangedIds = [
            this._settings.connect('changed::enabled', () => this._scheduleSync()),
            this._settings.connect('changed::categories', () => this._scheduleSync()),
        ];

        this._migrateManagedFolderIds();
        console.log('[Smart App Folders] Extension enabled');

        this._scheduleSync();
    }

    disable() {
        this._active = false;
        this._cancelPendingSync();

        if (this._installedChangedId) {
            this._appSystem?.disconnect(this._installedChangedId);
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

        console.log('[Smart App Folders] Extension disabled');
    }

    _scheduleSync() {
        if (!this._active)
            return;

        this._cancelPendingSync();
        this._syncTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            SYNC_DEBOUNCE_MS,
            () => {
                this._syncTimerId = null;
                if (this._active)
                    this._scanApplications();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _cancelPendingSync() {
        if (this._syncTimerId) {
            GLib.source_remove(this._syncTimerId);
            this._syncTimerId = null;
        }
    }

    _migrateManagedFolderIds() {
        if (!this._folderSettings || !this._settings)
            return;

        const folderIds = this._folderSettings.get_strv('folder-children');
        const registered = new Set(
            this._settings.get_strv(MANAGED_FOLDER_IDS_KEY)
        );
        let changed = false;

        for (const folderId of folderIds) {
            if (!folderId.startsWith(MANAGED_FOLDER_PREFIX) ||
                registered.has(folderId))
                continue;

            const rule = CATEGORY_FOLDERS.find(item =>
                folderId === `${MANAGED_FOLDER_PREFIX}${item.id}`);
            if (rule && this._isSafelyIdentifiedLegacyFolder(folderId, rule)) {
                registered.add(folderId);
                changed = true;
            }
        }

        if (changed)
            this._settings.set_strv(MANAGED_FOLDER_IDS_KEY, [...registered]);
    }

    _isSafelyIdentifiedLegacyFolder(folderId, rule) {
        const settings = new Gio.Settings({
            schema_id: FOLDER_SCHEMA,
            path: `${FOLDER_SETTINGS_PATH}folders/${folderId}/`,
        });
        const categories = settings.get_strv('categories');
        const name = settings.get_string('name');
        const matchesCategories =
            categories.length > 0 &&
            categories.every(category => rule.categories.includes(category));
        const matchesName = name === rule.directory ||
            name === rule.englishName ||
            rule.legacyNames.includes(name) ||
            name === getTranslatedFolderName(rule);

        return matchesCategories || matchesName;
    }

    _scanApplications() {
        if (!this._active)
            return;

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
                    `[Smart App Folders] Error reading an application: ${error}`
                );
            }
        }

        results.sort((a, b) => a.name.localeCompare(b.name));

        console.log(
            `[Smart App Folders] Installed applications detected: ${results.length}`
        );

        this._syncFolders(results);
    }

    _syncFolders(applications) {
        const folderIds = this._folderSettings.get_strv('folder-children');
        const registeredIds = new Set(
            this._settings.get_strv(MANAGED_FOLDER_IDS_KEY)
        );
        const managedIds = new Set(
            folderIds.filter(id => registeredIds.has(id))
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
                if (folderApps.has(app.id) ||
                    (!excludedApps.has(app.id) &&
                     reservesCategories &&
                     categories.some(category =>
                         app.categories.includes(category))))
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

            const folderId = `${MANAGED_FOLDER_PREFIX}${rule.id}`;
            let currentApps = [];
            let excludedApps = new Set();
            if (managedIds.has(folderId)) {
                const settings = new Gio.Settings({
                    schema_id: FOLDER_SCHEMA,
                    path: `${FOLDER_SETTINGS_PATH}folders/${folderId}/`,
                });
                excludedApps = new Set(settings.get_strv('excluded-apps'));
                const installedIds = new Set(applications.map(app => app.id));
                currentApps = settings.get_strv('apps')
                    .filter(id => installedIds.has(id) && !excludedApps.has(id));
            }

            const matchingApps = getMatchingAppIds(
                applications,
                rule,
                assignedAppIds,
                excludedApps
            );
            const folderMatches = [...new Set([
                ...matchingApps,
                ...currentApps,
            ])].filter(id => !excludedApps.has(id));

            if (folderMatches.length === 0)
                continue;

            if (!this._ensureFolder(folderId, rule, folderMatches))
                return;

            activeFolders.set(folderId, rule);
            folderMatches.forEach(id => assignedAppIds.add(id));
        }

        const updatedFolderIds = [
            ...activeFolders.keys(),
            ...folderIds.filter(id => !managedIds.has(id)),
        ];

        this._setFolderChildren(updatedFolderIds);

        console.log(
            `[Smart App Folders] Synchronized managed folders: ${activeFolders.size}`
        );
    }

    _ensureFolder(folderId, rule, folderApps) {
        const settings = new Gio.Settings({
            schema_id: FOLDER_SCHEMA,
            path: `${FOLDER_SETTINGS_PATH}folders/${folderId}/`,
        });

        const currentName = settings.get_string('name');
        const isNewFolder = currentName === '';
        const currentCategories = settings.get_strv('categories');
        const currentApps = settings.get_strv('apps');
        const excludedApps = new Set(settings.get_strv('excluded-apps'));
        const updatedApps = folderApps.filter(id => !excludedApps.has(id));

        const updates = [];
        const {name: folderName, translate} = getFolderNameSettings(rule);
        if (isNewFolder || currentCategories.length === 0) {
            updates.push(['categories', rule.categories]);
        }
        if (updatedApps.length !== currentApps.length ||
            updatedApps.some((id, index) => id !== currentApps[index])) {
            updates.push(['apps', updatedApps]);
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
                    `[Smart App Folders] Could not update folder ${folderId} (${key})`
                );
                return false;
            }
        }
        settings.apply();

        const registeredIds = new Set(
            this._settings.get_strv(MANAGED_FOLDER_IDS_KEY)
        );
        if (!registeredIds.has(folderId)) {
            registeredIds.add(folderId);
            if (!this._settings.set_strv(
                MANAGED_FOLDER_IDS_KEY,
                [...registeredIds]
            )) {
                console.error(
                    `[Smart App Folders] Could not register managed folder ${folderId}`
                );
                return false;
            }
        }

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
                '[Smart App Folders] Could not update GNOME app folders'
            );
        }
    }

    _removeManagedFolders() {
        if (!this._folderSettings)
            return;

        const folderIds = this._folderSettings.get_strv('folder-children');
        const registeredIds = new Set(
            this._settings?.get_strv(MANAGED_FOLDER_IDS_KEY) ?? []
        );
        this._setFolderChildren(
            folderIds.filter(id => !registeredIds.has(id))
        );
    }
}
