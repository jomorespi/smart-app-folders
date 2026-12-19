import {CATEGORY_FOLDERS, getMatchingAppIds} from './categoryFolders.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const development = CATEGORY_FOLDERS.find(rule => rule.id === 'development');
const office = CATEGORY_FOLDERS.find(rule => rule.id === 'office');

const applications = [
    {id: 'org.example.Code.desktop', categories: ['Development']},
    {id: 'org.example.Writer.desktop', categories: ['Office']},
    {id: 'org.example.Multi.desktop', categories: ['Development', 'Office']},
    {id: 'org.example.Unknown.desktop', categories: []},
];

assert(
    getMatchingAppIds(applications, development).length === 2,
    'A category with one or more matching applications must be eligible'
);

assert(
    getMatchingAppIds(applications, office).length === 2,
    'Office category matches both office applications'
);

assert(
    getMatchingAppIds(applications, development,
        new Set(), new Set(['org.example.Multi.desktop']))
        .join(',') === 'org.example.Code.desktop',
    'Excluded applications must not be classified'
);

assert(
    getMatchingAppIds(applications, development,
        new Set(['org.example.Multi.desktop']))
        .join(',') === 'org.example.Code.desktop',
    'An already assigned application must not be duplicated'
);

assert(
    getMatchingAppIds(applications, {
        categories: ['AudioVideo'],
    }).length === 0,
    'Applications without a compatible category must remain unclassified'
);

print('Smart App Folders classification tests passed');
