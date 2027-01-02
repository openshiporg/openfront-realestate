const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');

function load(file, ports) {
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const { outputText } = ts.transpileModule(source, { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const out = {};
  new Function('exports', 'require', outputText)(out, id => ports[id] ?? (id.startsWith('react') ? require(id) : {}));
  return out;
}

function nodes(root) {
  if (Array.isArray(root)) return root.flatMap(nodes);
  return root?.props ? [root, ...nodes(root.props.children)] : [];
}
for (const view of ['agents', 'teams']) {
  test(view + ': failed read is not zero; successful empty recovers', async () => {
    const ui = { Stats: 'stats', EmptyState: 'empty', ErrorBanner: 'error' };
    let error = 'Read unavailable';
    const { PeoplePage } = load('features/platform/people/screens/PeoplePage.tsx', {
      '../actions/people': { getPlatformPeople: async () => ({ agents: [], teams: [], error }) },
      '@/features/dashboard/actions/auth': { getAuthenticatedUser: async () => ({ success: false }) },
      '../../lib/records': { getViewerPermissions: async () => ({}) },
      '../../components/PlatformUI': ui,
      '../../listings/components/FilterTabs': { FilterTabs: 'tabs' },
    });
    for (error of ['Read unavailable', '', null]) {
      const page = await PeoplePage({ searchParams: Promise.resolve({ view }) });
      const body = nodes(page), toolbar = nodes(page.props.toolbar);
      assert.equal(body.some(n => n.type === 'error'), error !== null);
      assert.equal(body.some(n => n.type === 'empty'), error === null);
      assert.equal(toolbar.some(n => n.type === 'stats'), error === null);
      const tabs = toolbar.find(n => n.type === 'tabs').props.items;
      assert.deepEqual(tabs.map(t => t.count), error === null ? [0, 0] : [null, null]);
      assert.equal(tabs.find(t => t.active).href, '/dashboard/platform/people' + (view === 'teams' ? '?view=teams' : ''));
    }
  });
}
// Append to proposed tests/real-estate-navigation.test.cjs (load and nodes above).
for (const view of ['agents', 'teams']) {
  test(view + ': tab badges and keyed rows recover after unavailable read', async () => {
    const tabs = load('features/platform/listings/components/FilterTabs.tsx', {
      'next/link': { default: 'a' }, '@/lib/utils': { cn: () => '' },
      '../../components/styles': { tabClass: () => '' },
    });
    let result = { agents: [], teams: [], error: 'Unavailable' };
    const { PeoplePage } = load('features/platform/people/screens/PeoplePage.tsx', {
      '../actions/people': { getPlatformPeople: async () => result },
      '@/features/dashboard/actions/auth': { getAuthenticatedUser: async () => ({ success: false }) },
      '../../lib/records': { getViewerPermissions: async () => ({}) },
      '../../leads/lib/labels': { humanize: x => x }, '../../lib/plural': { plural: String },
      '../../components/PlatformUI': { PlatformPage: 'main', Stats: 'stats', ErrorBanner: 'error',
        EmptyState: 'empty', DataTable: 'table', Td: 'td', StatusCell: 'span' },
      '../components/MemberForms': { MemberRowActions: 'actions' },
      '../../listings/components/FilterTabs': tabs,
    });
    for (const recovered of [false, true]) {
      if (recovered) result = { error: null,
        agents: [{ id: 'a', name: 'A', licenseNumber: 'L', memberships: [{ membershipRole: 'agent' }],
          leadCount: 1, showingCount: 0, dealCount: 0, listingCount: 0 }],
        teams: ['active', 'inactive'].map(status => ({ id: status, status, name: status,
          description: 'Group', members: [], leadCount: 0, dealCount: 0 })),
      };
      const page = await PeoplePage({ searchParams: Promise.resolve({ view }) });
      const toolbar = nodes(page.props.toolbar), body = nodes(page);
      const links = nodes(tabs.FilterTabs(toolbar.find(n => n.type === tabs.FilterTabs).props)).filter(n => n.type === 'a');
      assert.deepEqual(links.map(n => n.props.href), ['/dashboard/platform/people', '/dashboard/platform/people?view=teams']);
      assert.deepEqual(links.map(n => n.props['aria-current']), view === 'teams' ? [undefined, 'page'] : ['page', undefined]);
      assert.deepEqual(links.flatMap(link => nodes(link).filter(n => n.type === 'span').map(n => n.props.children)), recovered ? [1, 2] : []);
      assert.deepEqual(toolbar.find(n => n.type === 'stats')?.props.items.map(pair => pair[1]), recovered ? [1, 1, 2, 1] : undefined);
      assert.deepEqual(body.filter(n => n.type === 'tr').map(n => n.key), !recovered ? [] : view === 'teams' ? ['active', 'inactive'] : ['a']);
      assert.equal(body.some(n => n.type === 'empty'), false);
      assert.equal(body.some(n => n.type === 'error'), !recovered);
    }
    for (const [agentCount, teamCount] of [[100, 2], [1, 100], [100, 100], [99, 99]]) {
      result = { error: null,
        agents: Array.from({ length: agentCount }, (_, i) => ({ id: 'a' + i, name: 'Agent ' + i, memberships: [],
          leadCount: 0, showingCount: 0, dealCount: 0, listingCount: 0, licenseNumber: i ? null : 'L' })),
        teams: Array.from({ length: teamCount }, (_, i) => ({ id: 't' + i, name: 'Team ' + i,
          status: i ? 'inactive' : 'active', members: [], description: 'Group', leadCount: 0, dealCount: 0 })),
      };
      const page = await PeoplePage({ searchParams: Promise.resolve({ view }) });
      const toolbar = nodes(page.props.toolbar);
      assert.deepEqual(toolbar.find(n => n.type === 'stats').props.items, [
        [agentCount === 100 ? 'Agents shown' : 'Agents', agentCount], [agentCount === 100 ? 'Licensed shown' : 'Licensed', 1],
        [teamCount === 100 ? 'Teams shown' : 'Teams', teamCount], [teamCount === 100 ? 'Active shown' : 'Active teams', 1],
      ]);
      const links = nodes(tabs.FilterTabs(toolbar.find(n => n.type === tabs.FilterTabs).props)).filter(n => n.type === 'a');
      assert.deepEqual(links.map(link => nodes(link).find(n => n.type === 'span')?.props.children),
        [agentCount === 100 ? undefined : agentCount, teamCount === 100 ? undefined : teamCount]);
    }
  });
}
