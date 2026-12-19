import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const CATEGORY_FOLDERS = [
    {
        id: 'development',
        directory: 'Development.directory',
        englishName: 'Programming',
        fallbackName: 'Development',
        legacyNames: ['Development'],
        categories: ['Development'],
    },
    {
        id: 'games',
        directory: 'Game.directory',
        englishName: 'Games',
        fallbackName: 'Games',
        legacyNames: [],
        categories: ['Game'],
    },
    {
        id: 'graphics',
        directory: 'Graphics.directory',
        englishName: 'Graphics',
        fallbackName: 'Graphics',
        legacyNames: [],
        categories: ['Graphics'],
    },
    {
        id: 'multimedia',
        directory: 'AudioVideo.directory',
        englishName: 'Sound & Video',
        fallbackName: 'Multimedia',
        legacyNames: ['Multimedia'],
        categories: ['AudioVideo'],
    },
    {
        id: 'network',
        directory: 'Network.directory',
        englishName: 'Internet',
        fallbackName: 'Internet',
        legacyNames: [],
        categories: ['Network'],
    },
    {
        id: 'office',
        directory: 'Office.directory',
        englishName: 'Office',
        fallbackName: 'Office',
        legacyNames: [],
        categories: ['Office'],
    },
    {
        id: 'education',
        directory: 'Education.directory',
        englishName: 'Education',
        fallbackName: 'Education',
        legacyNames: [],
        categories: ['Education'],
    },
    {
        id: 'science',
        directory: 'GnomeScience.directory',
        englishName: 'Science',
        fallbackName: 'Science',
        legacyNames: [],
        categories: ['Science'],
    },
    {
        id: 'settings',
        directory: 'Settings.directory',
        englishName: 'Settings',
        fallbackName: 'Settings',
        legacyNames: ['Preferences'],
        translationDomain: 'gnome-shell',
        translationMessage: 'Settings',
        categories: ['Settings'],
    },
    {
        id: 'system',
        directory: 'System.directory',
        englishName: 'System',
        fallbackName: 'System',
        legacyNames: [],
        translationDomain: 'gnome-shell',
        translationMessage: 'System',
        categories: ['System'],
    },
    {
        id: 'utilities',
        directory: 'Utility.directory',
        englishName: 'Accessories',
        fallbackName: 'Utilities',
        legacyNames: ['Utilities'],
        categories: ['Utility'],
    },
];

function getDirectoryFile(directory) {
    for (const dataDir of GLib.get_system_data_dirs()) {
        const path = GLib.build_filenamev([
            dataDir, 'desktop-directories', directory,
        ]);
        const file = Gio.File.new_for_path(path);
        if (file.query_exists(null))
            return file;
    }

    return null;
}

function getDirectoryTranslation(rule) {
    const file = getDirectoryFile(rule.directory);
    if (!file)
        return null;

    const keyFile = GLib.KeyFile.new();
    keyFile.load_from_file(file.get_path(), GLib.KeyFileFlags.NONE);
    const name = keyFile.get_locale_string('Desktop Entry', 'Name', null);

    for (const key of ['X-GNOME-Gettext-Domain', 'X-Ubuntu-Gettext-Domain']) {
        try {
            const domain = keyFile.get_string('Desktop Entry', key);
            const translated = GLib.dgettext(domain, name);
            if (translated !== name)
                return translated;
        } catch {
            // Directory files may use either gettext-domain key.
        }
    }

    return null;
}

export function getTranslatedFolderName(rule) {
    if (rule.translationDomain)
        return GLib.dgettext(rule.translationDomain, rule.translationMessage);

    const directoryTranslation = getDirectoryTranslation(rule);
    if (directoryTranslation)
        return directoryTranslation;

    const shellTranslation = GLib.dgettext('gnome-shell', rule.englishName);
    if (shellTranslation !== rule.englishName)
        return shellTranslation;

    return rule.fallbackName;
}

export function getFolderNameSettings(rule) {
    if (rule.translationDomain) {
        return {
            name: getTranslatedFolderName(rule),
            translate: false,
        };
    }

    return {
        name: rule.directory,
        translate: true,
    };
}

export function getMatchingAppIds(
    applications,
    rule,
    assignedAppIds = new Set(),
    excludedAppIds = new Set()
) {
    return applications
        .filter(app =>
            !assignedAppIds.has(app.id) &&
            !excludedAppIds.has(app.id) &&
            rule.categories.some(category => app.categories.includes(category)))
        .map(app => app.id);
}
